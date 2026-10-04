import time
from datetime import date

from openai import APIConnectionError, APIStatusError, AsyncOpenAI, OpenAI, RateLimitError
import httpx
import base64
import subprocess
import logging

from app.core.config import settings

logger = logging.getLogger(__name__)

# Gemini free tier giới hạn lượt/ngày RIÊNG cho từng model (~20 lượt) → xoay vòng qua nhiều model.
# Thứ tự = ưu tiên (chất lượng trước, model lite cuối). Ghi đè bằng biến môi trường LLM_MODELS.
GEMINI_MODELS = [
    "gemini-3.6-flash",
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-3.5-flash",
    "gemini-flash-latest",
    "gemini-3.1-flash-lite",
]


# Gemini lỗi hết các model → đi thẳng provider dự phòng trong khoảng này (giây), khỏi thử lại từng model
GEMINI_COOLDOWN = 300


def _has_image(messages) -> bool:
    return any(
        isinstance(m, dict) and isinstance(m.get("content"), list)
        and any(isinstance(p, dict) and p.get("type") == "image_url" for p in m["content"])
        for m in messages or []
    )


def _is_daily_quota(err: Exception) -> bool:
    msg = str(err)
    return "PerDay" in msg or "per day" in msg.lower()


def _to_grayscale(image: bytes) -> bytes | None:
    """Ảnh → JPEG đen trắng bằng ffmpeg (có sẵn trong image ai-svc cho TTS). Lỗi thì None (dùng ảnh gốc)."""
    try:
        out = subprocess.run(
            ["ffmpeg", "-loglevel", "error", "-i", "pipe:0", "-vf", "format=gray",
             "-frames:v", "1", "-f", "image2", "-c:v", "mjpeg", "pipe:1"],
            input=image, capture_output=True, timeout=20, check=True,
        )
        return out.stdout or None
    except Exception as exc:
        logger.warning("Không chuyển được ảnh sang đen trắng: %s", exc)
        return None


class LLMClient:
    def __init__(self):
        if settings.llm_provider == "openai":
            self._client = OpenAI(api_key=settings.llm_api_key)
            models = ["gpt-4o-mini"]
            self._embed_model = "text-embedding-3-small"
        elif settings.llm_provider == "gemini":
            # Gemini có lớp tương thích OpenAI — chỉ đổi base_url + model, không cần SDK riêng
            self._client = OpenAI(
                api_key=settings.llm_api_key,
                base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
                # Không tự thử lại: hết lượt thì chuyển model ngay (xem chat())
                max_retries=0,
            )
            models = GEMINI_MODELS
            self._embed_model = "gemini-embedding-001"
        elif settings.llm_provider == "ollama":
            self._client = OpenAI(base_url="http://ollama:11434/v1", api_key="ollama")
            models = ["llama3.1"]
            self._embed_model = "nomic-embed-text"
        else:
            raise NotImplementedError(f"LLM_PROVIDER '{settings.llm_provider}' chưa được hỗ trợ")
        override = [m.strip() for m in settings.llm_models.split(",") if m.strip()]
        self._models: list[str] = override or models
        # model → ngày đã hết hạn mức (nhớ trong tiến trình, qua ngày thì thử lại)
        self._exhausted: dict[str, date] = {}
        self._last_model: str | None = None
        # Provider dự phòng (API tương thích OpenAI, mặc định Groq), dùng chung cấu hình với Coach
        fallback_key = settings.coach_fallback_api_key or settings.e2_api_key
        self._fallback = (OpenAI(api_key=fallback_key, base_url=settings.coach_fallback_base_url, max_retries=0)
                          if settings.llm_fallback and fallback_key else None)
        self._down_until = 0.0

    @property
    def client(self) -> OpenAI:
        """Client OpenAI-compatible thô — dùng khi cần tính năng ngoài generate/generate_json (vd tool-calling)."""
        return self._client

    @property
    def model(self) -> str:
        """Model sẽ dùng cho lần gọi tới (model đầu tiên chưa hết hạn mức hôm nay)."""
        return self._available()[0]

    @property
    def embed_model(self) -> str:
        """Model tạo vector — lưu kèm vector để biết khi nào phải tạo lại."""
        return self._embed_model

    @property
    def last_model(self) -> str:
        """Model thực sự trả lời lần gọi gần nhất — ghi vào model_used."""
        return self._last_model or self.model

    def use_model(self, model: str) -> None:
        """Chỉ dùng một model (script chọn model thủ công)."""
        self._models = [model]
        self._exhausted.pop(model, None)

    def _available(self) -> list[str]:
        today = date.today()
        ready = [m for m in self._models if self._exhausted.get(m) != today]
        return ready or self._models  # hết cả thì vẫn thử lại (có thể đã qua ngày theo giờ Google)

    def _fallback_chat(self, **kwargs):
        response = self._fallback.chat.completions.create(model=settings.coach_fallback_model, **kwargs)
        self._last_model = settings.coach_fallback_model
        return response

    def chat(self, model: str | None = None, only: list[str] | None = None, budget: float | None = None,
             fallback: bool = True, **kwargs):
        """chat.completions.create với xoay vòng model: model hết lượt ngày / quá tải (429, 503) thì
        chuyển sang model kế tiếp. Lỗi khác ném ra ngay.
        `model`: ghim một model, không xoay (vd. các vòng tool-calling sau phải cùng model với vòng đầu,
        vì chữ ký thought_signature của Gemini chỉ hợp lệ với chính model đã tạo ra nó).
        `budget`: tổng số giây được thử (kể cả chờ); hết thì dừng, không thử model kế tiếp.
        `fallback`: hết model / quá tải thì gọi provider dự phòng (LLM_FALLBACK). Coach tắt vì tự chạy lại
        cả chuỗi tool bằng provider dự phòng."""
        deadline = time.monotonic() + budget if budget else None
        last_err: Exception | None = None
        pinned = model is not None
        can_fallback = (fallback and not pinned and self._fallback is not None
                        and not _has_image(kwargs.get("messages")))
        tried_fallback = False
        if can_fallback and budget is None:
            deadline = time.monotonic() + settings.llm_budget
        if can_fallback and (settings.llm_primary == "fallback" or time.monotonic() < self._down_until):
            tried_fallback = True
            try:
                return self._fallback_chat(**kwargs)
            except Exception as e:
                logger.warning("LLM dự phòng %s lỗi (%s), thử Gemini", settings.coach_fallback_model, e)
        # Model ghim không đổi được → quá tải thì chờ 2s, 4s rồi thử lại (tối đa 3 lần)
        # `only`: chỉ xoay trong các model này (vd. Coach không dùng model lite để giữ chất lượng)
        candidates = [model] * 3 if pinned else [m for m in self._available() if not only or m in only]
        if not candidates:
            raise RuntimeError("Không còn model phù hợp còn lượt hôm nay")
        for attempt, name in enumerate(candidates):
            if deadline and attempt and time.monotonic() > deadline:
                logger.warning("LLM hết thời gian cho phép (%ss), dừng thử model khác", budget)
                break
            if pinned and attempt:
                time.sleep(2 * attempt)
            try:
                response = self._client.chat.completions.create(model=name, **kwargs)
                self._last_model = name
                return response
            except RateLimitError as e:
                last_err = e
                if _is_daily_quota(e):
                    self._exhausted[name] = date.today()
                    logger.warning("LLM %s hết hạn mức ngày, chuyển model khác", name)
                    if pinned:
                        break  # hết lượt ngày thì thử lại cũng vô ích
                else:
                    logger.warning("LLM %s bị giới hạn theo phút, thử lại / model khác", name)
            except APIConnectionError as e:
                # Gồm cả quá thời gian chờ (APITimeoutError): model treo thì xử lý như quá tải
                logger.warning("LLM %s không phản hồi (%s), thử lại / model khác", name, type(e).__name__)
                last_err = e
            except APIStatusError as e:
                if e.status_code == 404 and not pinned:
                    # Model không còn mở cho key này (vd. Google ngừng model cũ với key mới) → bỏ qua cả ngày
                    self._exhausted[name] = date.today()
                    logger.warning("LLM %s không dùng được với key này (404), chuyển model khác", name)
                    last_err = e
                    continue
                if e.status_code not in (500, 502, 503, 504):
                    raise
                logger.warning("LLM %s lỗi %s (quá tải), thử lại / model khác", name, e.status_code)
                last_err = e
        assert last_err is not None
        if can_fallback and not tried_fallback:
            self._down_until = time.monotonic() + GEMINI_COOLDOWN
            logger.warning("Gemini lỗi hết các model (%s), chuyển provider dự phòng %s",
                           type(last_err).__name__, settings.coach_fallback_model)
            return self._fallback_chat(**kwargs)
        raise last_err

    def async_client(self) -> AsyncOpenAI:
        """AsyncOpenAI cùng provider/key/base_url với client đồng bộ (dùng trong consumer async)."""
        return AsyncOpenAI(api_key=self._client.api_key, base_url=self._client.base_url)

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        response = self.chat(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        )
        return response.choices[0].message.content

    def generate_json(self, system_prompt: str, user_prompt: str, image_url: str | None = None,
                      grayscale: bool = False) -> str:
        """Sinh output bắt buộc là JSON hợp lệ (dùng response_format json_object).
        Dùng cho structured output như sinh câu hỏi — kết quả parse bằng Pydantic.
        `grayscale`: chuyển ảnh sang đen trắng trước khi gửi (Part 1 hiện ảnh đen trắng như đề thật,
        model phải thấy đúng ảnh học viên thấy)."""

        if image_url:
            # Thay thế localhost bằng minio để tải file từ local network trong Docker
            internal_url = image_url.replace(
                settings.minio_public_base_url, f"http://{settings.minio_endpoint}:{settings.minio_port}"
            ).replace("localhost", "minio")
            try:
                response_img = httpx.get(internal_url, timeout=10.0)
                response_img.raise_for_status()
                image_bytes = response_img.content
                content_type = response_img.headers.get("content-type", "image/jpeg")
                if grayscale:
                    gray = _to_grayscale(image_bytes)
                    if gray:
                        image_bytes, content_type = gray, "image/jpeg"
                base64_img = base64.b64encode(image_bytes).decode('utf-8')
                data_uri = f"data:{content_type};base64,{base64_img}"

                user_content = [
                    {"type": "text", "text": user_prompt},
                    {"type": "image_url", "image_url": {"url": data_uri}}
                ]
            except Exception as e:
                logger.error(f"Lỗi tải ảnh từ {internal_url}: {e}")
                # Fallback nếu không tải được ảnh
                user_content = user_prompt
        else:
            user_content = user_prompt

        response = self.chat(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content},
            ],
            response_format={"type": "json_object"},
        )
        return response.choices[0].message.content

    def embed(self, text: str) -> list[float]:
        # openai / gemini hỗ trợ tham số chuẩn OpenAI "dimensions" để ép số chiều ngay tại API
        # (Gemini map sang output_dimensionality nội bộ) — cho vector đã chuẩn hoá đúng 1536 chiều
        # từ nguồn, thay vì tự cắt mảng 3072 chiều mặc định của gemini-embedding-001 sau khi nhận về.
        # Ollama (nomic-embed-text, cố định 768 chiều) không hỗ trợ tham số này nên bỏ qua, vẫn dựa
        # vào bước pad thủ công bên dưới để khớp schema DB vector(1536).
        kwargs = {}
        if settings.llm_provider in ("openai", "gemini"):
            kwargs["dimensions"] = 1536
        response = self._client.embeddings.create(
            model=self._embed_model,
            input=text,
            **kwargs,
        )
        embedding = response.data[0].embedding
        # Fallback cho model không hỗ trợ "dimensions" (vd Ollama) — pad 0 cho đủ 1536 chiều
        if len(embedding) < 1536:
            embedding = embedding + [0.0] * (1536 - len(embedding))
        return embedding[:1536]


llm_client = LLMClient()
