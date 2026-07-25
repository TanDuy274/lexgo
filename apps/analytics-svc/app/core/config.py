from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """
    pydantic-settings tự map biến môi trường vào field cùng tên (không phân biệt hoa/thường),
    khớp đúng với các biến đã khai báo trong docker-compose.yml (env_file: .env).
    """

    database_url: str
    rabbitmq_url: str

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
