from openai import OpenAI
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
            # Ép về đúng 1536 chiều để KHỚP với VECTOR(1536) đã thiết kế trong schema —
            # gemini-embedding-001 mặc định trả về 3072 chiều nếu không truyền tham số này.
            extra_body={"output_dimensionality": 1536} if settings.llm_provider == "gemini" else {},
        )
        return response.data[0].embedding


llm_client = LLMClient()