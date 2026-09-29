from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """
    pydantic-settings tự map biến môi trường vào field cùng tên (không phân biệt hoa/thường),
    khớp đúng với các biến đã khai báo trong docker-compose.yml (env_file: .env).
    """

    database_url: str
    rabbitmq_url: str
    # Lộ trình thích ứng: báo tiến độ cho practice-svc sau mỗi attempt (C4)
    practice_svc_url: str = "http://practice-svc:3003"
    internal_secret: str = "lexgo-internal-secret-2026"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
