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
    # Không có mặc định: thiếu INTERNAL_SECRET thì route nội bộ từ chối mọi request
    internal_secret: str = ""
    # user-svc: thông báo trong ứng dụng (POST /notifications/internal)
    user_svc_url: str = "http://user-svc:3001"
    # Dữ liệu câu hỏi (tên chủ đề, kho của câu, số câu kho luyện) lấy qua API nội bộ content-svc,
    # không đọc schema content_svc (docs/api-contracts/content-internal.md)
    content_svc_url: str = "http://content-svc:3002"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
