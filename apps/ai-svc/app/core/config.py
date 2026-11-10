from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str
    rabbitmq_url: str
    llm_provider: str = "gemini"   # gemini | openai | ollama (khớp env.example / docker-compose.yml)
    llm_api_key: str = ""
    # Danh sách model chat theo thứ tự ưu tiên, ngăn bằng dấu phẩy; rỗng = mặc định theo provider
    # (Gemini: xoay vòng nhiều model vì hạn mức free tính riêng từng model, xem llm_client.py)
    llm_models: str = ""
    # Model riêng cho AI Coach (ngăn bằng dấu phẩy); rỗng = mọi model trong danh sách trừ bản "lite"
    coach_models: str = ""
    # Provider dự phòng riêng cho AI Coach (API tương thích OpenAI, có tool-calling) khi Gemini lỗi / hết
    # lượt / treo. Key rỗng thì dùng lại E2_API_KEY (Groq, đã dùng cho đánh giá E2); không có key thì tắt.
    coach_fallback_base_url: str = "https://api.groq.com/openai/v1"
    coach_fallback_model: str = "openai/gpt-oss-120b"
    coach_fallback_api_key: str = ""
    e2_api_key: str = ""
    # Dự phòng chung cho mọi lời gọi LLM văn bản (giải thích, gợi ý soạn đề, sinh câu / từ vựng, đặt tên chặng):
    # Gemini hết lượt / quá tải thì gọi provider dự phòng ở trên (COACH_FALLBACK_*). Yêu cầu có ảnh không
    # dự phòng (model dự phòng không đọc ảnh). Tắt: LLM_FALLBACK=false
    llm_fallback: bool = True
    # gemini: thử Gemini trước, lỗi mới sang dự phòng. fallback: dùng provider dự phòng trước cho cả Coach
    # (vd. hôm demo khi Gemini free đã hết lượt ngày, khỏi mất ~45 giây thử lần lượt từng model)
    llm_primary: str = "gemini"
    # Có dự phòng thì chỉ thử các model Gemini trong ngần này giây (503 quá tải có khi treo 10–15 giây mỗi
    # model), quá thì sang dự phòng. Coach dùng COACH_LLM_BUDGET riêng.
    llm_budget: float = 20
    # Thời gian chờ tối đa mỗi lần gọi LLM của Coach và tổng thời gian thử các model Gemini (giây)
    coach_llm_timeout: float = 25
    coach_llm_budget: float = 45
    practice_svc_url: str = "http://practice-svc:3003"
    # user-svc (thông báo trong ứng dụng: POST /notifications/internal)
    user_svc_url: str = "http://user-svc:3001"
    # Lượt chạy AI Coach (POST /coach/runs → thăm dò GET /coach/runs/{id}) lưu ở Redis để bản ai-svc nào
    # (khi scale qua Traefik) hay ai-svc vừa khởi động lại cũng trả được
    redis_url: str = "redis://redis:6379/0"

    # URL nội bộ Docker để ai-svc gọi content-svc (không qua api-gateway, nên không có tiền tố /api)
    # Port 3002 khớp với PORT=3002 trong docker-compose.yml của content-svc
    content_svc_url: str = "http://content-svc:3002"
    # analytics-svc (FastAPI) — gọi thẳng trong mạng Docker, không qua gateway
    analytics_svc_url: str = "http://analytics-svc:8000"
    # Secret xác thực request nội bộ giữa các service. Không có mặc định: thiếu thì route nội bộ
    # từ chối mọi request (app/core/auth.py require_internal)
    internal_secret: str = ""

    # MinIO
    minio_endpoint: str = "minio"
    minio_port: int = 9000
    minio_access_key: str = "toeic"
    minio_secret_key: str = "toeic_pass"
    minio_secure: bool = False
    minio_bucket: str = "content"
    # Địa chỉ public của file media. Cùng tên biến MINIO_PUBLIC_URL với content-svc; vẫn nhận tên cũ
    # MINIO_PUBLIC_BASE_URL để .env / compose cũ không phải sửa
    minio_public_base_url: str = Field(
        default="http://localhost:9000",
        validation_alias=AliasChoices("MINIO_PUBLIC_URL", "MINIO_PUBLIC_BASE_URL"),
    )

    # Kho ảnh Unsplash cho Part 1 (Access Key của ứng dụng; rỗng = tắt tìm ảnh). Tên app dùng trong utm_source
    # của link ghi công, theo điều khoản Unsplash API.
    unsplash_access_key: str = ""
    unsplash_app_name: str = "lexgo"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
