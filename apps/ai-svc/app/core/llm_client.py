from openai import AsyncOpenAI, OpenAI
import httpx
import base64
import logging

from app.core.config import settings

logger = logging.getLogger(__name__)


class LLMClient:
    def __init__(self):
        if settings.llm_provider == "openai":
            self._client = OpenAI(api_key=settings.llm_api_key)
            self._model = "gpt-4o-mini"
            self._embed_model = "text-embedding-3-small"
        elif settings.llm_provider == "gemini":
            # Gemini có lớp tương thích OpenAI — chỉ đổi base_url + model, không cần SDK riêng
            self._client = OpenAI(
                api_key=settings.llm_api_key,
                base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
            )
            self._model = "gemini-3.6-flash"
            self._embed_model = "gemini-embedding-001"
        elif settings.llm_provider == "ollama":
            self._client = OpenAI(base_url="http://ollama:11434/v1", api_key="ollama")
            self._model = "llama3.1"
            self._embed_model = "nomic-embed-text"
        else:
            raise NotImplementedError(f"LLM_PROVIDER '{settings.llm_provider}' chưa được hỗ trợ")

    @property
    def client(self) -> OpenAI:
        """Client OpenAI-compatible thô — dùng khi cần tính năng ngoài generate/generate_json (vd tool-calling)."""
        return self._client

    @property
    def model(self) -> str:
        """Tên model chat đang dùng — ghi vào model_used thay vì hardcode."""
        return self._model

    def async_client(self) -> AsyncOpenAI:
        """AsyncOpenAI cùng provider/key/base_url với client đồng bộ (dùng trong consumer async)."""
        return AsyncOpenAI(api_key=self._client.api_key, base_url=self._client.base_url)

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        response = self._client.chat.completions.create(
            model=self._model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        )
        return response.choices[0].message.content

    def generate_json(self, system_prompt: str, user_prompt: str, image_url: str | None = None) -> str:
        """Sinh output bắt buộc là JSON hợp lệ (dùng response_format json_object).
        Dùng cho structured output như sinh câu hỏi — kết quả parse bằng Pydantic."""
        
        if image_url:
            # Thay thế localhost bằng minio để tải file từ local network trong Docker
            internal_url = image_url.replace("localhost", "minio")
            try:
                response_img = httpx.get(internal_url, timeout=10.0)
                response_img.raise_for_status()
                base64_img = base64.b64encode(response_img.content).decode('utf-8')
                content_type = response_img.headers.get("content-type", "image/jpeg")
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
            
        response = self._client.chat.completions.create(
            model=self._model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content},
            ],
            response_format={"type": "json_object"},
        )
        return response.choices[0].message.content

    def embed(self, text: str) -> list[float]:
        response = self._client.embeddings.create(
            model=self._embed_model,
            input=text,
        )
        embedding = response.data[0].embedding
        # Pad to 1536 to match db schema vector(1536)
        if len(embedding) < 1536:
            embedding = embedding + [0.0] * (1536 - len(embedding))
        return embedding[:1536]


llm_client = LLMClient()