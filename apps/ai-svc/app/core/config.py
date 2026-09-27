from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str
    rabbitmq_url: str
    llm_provider: str = "openai"   # openai | gemini | ollama
    llm_api_key: str = ""
    # Danh sách model chat theo thứ tự ưu tiên, ngăn bằng dấu phẩy; rỗng = mặc định theo provider
    # (Gemini: xoay vòng nhiều model vì hạn mức free tính riêng từng model, xem llm_client.py)
    llm_models: str = ""
    # Model riêng cho AI Coach (ngăn bằng dấu phẩy); rỗng = mọi model trong danh sách trừ bản "lite"
    coach_models: str = ""
    practice_svc_url: str = "http://practice-svc:3003"

    # URL nội bộ Docker để ai-svc gọi content-svc (không qua api-gateway)
    # Port 3002 khớp với PORT=3002 trong docker-compose.yml của content-svc
    content_svc_url: str = "http://content-svc:3002/api"
    # analytics-svc (FastAPI) — gọi thẳng trong mạng Docker, không qua gateway
    analytics_svc_url: str = "http://analytics-svc:8000"
    # Secret dùng để xác thực request nội bộ giữa các service
    internal_secret: str = "change-me-in-env"

    # MinIO
    minio_endpoint: str = "minio"
    minio_port: int = 9000
    minio_access_key: str = "toeic"
    minio_secret_key: str = "toeic_pass"
    minio_secure: bool = False
    minio_bucket: str = "content"
    minio_public_base_url: str = "http://localhost:9000"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
