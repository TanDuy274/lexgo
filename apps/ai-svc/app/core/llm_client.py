from openai import OpenAI

from app.core.config import settings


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

    def generate_json(self, system_prompt: str, user_prompt: str) -> str:
        """Sinh output bắt buộc là JSON hợp lệ (dùng response_format json_object).
        Dùng cho structured output như sinh câu hỏi — kết quả parse bằng Pydantic."""
        response = self._client.chat.completions.create(
            model=self._model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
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