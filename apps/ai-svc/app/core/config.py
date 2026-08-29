from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str
    rabbitmq_url: str
    llm_provider: str = "openai"   # openai | gemini | ollama
    llm_api_key: str = ""

    # URL nội bộ Docker để ai-svc gọi content-svc (không qua api-gateway)
    # Port 3002 khớp với PORT=3002 trong docker-compose.yml của content-svc
    content_svc_url: str = "http://content-svc:3002/api"
    # Secret dùng để xác thực request nội bộ giữa các service
    internal_secret: str = "change-me-in-env"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
