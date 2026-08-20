import os
import json
from pydantic import BaseModel, Field
from openai import OpenAI

# Kiểm tra xem API Key đã được set chưa
api_key = os.getenv("OPENAI_API_KEY")
if not api_key:
    print("❌ Vui lòng set OPENAI_API_KEY trước khi chạy script.")
    print("Chạy lệnh: export OPENAI_API_KEY='sk-...'")
    exit(1)

client = OpenAI(
    api_key=api_key,
    base_url="https://generativelanguage.googleapis.com/v1beta/openai/"
)

# ------------------------------------------------------------------
# 1. Định nghĩa cấu trúc JSON (Pydantic Schema) mà AI bắt buộc phải trả về
# ------------------------------------------------------------------

class LearningPathTaskSchema(BaseModel):
    task_type: str = Field(description="Loại task: 'full_test', 'mini_test', 'part_practice', 'vocab_practice'")
    reference_id: str = Field(description="UUID giả lập của bài học/bài test (ví dụ: 'uuid-test-123')")
    estimated_duration_minutes: int = Field(description="Thời gian dự kiến hoàn thành (phút)")

class LearningPathModuleSchema(BaseModel):
    title: str = Field(description="Tiêu đề chặng học (VD: Tuần 1: Lấp lỗ hổng Part 5)")
    description: str = Field(description="Mô tả lý do AI đề xuất chặng học này dựa trên điểm yếu của user")
    focus_tags: list[str] = Field(description="Danh sách các tags tập trung, VD: ['relative_clause', 'part_5']")
    tasks: list[LearningPathTaskSchema] = Field(description="Danh sách các bài tập trong chặng này")

class LearningPathSchema(BaseModel):
    ai_model_version: str = Field(description="Tên model đã dùng, VD: 'gpt-4o-mini'")
    modules: list[LearningPathModuleSchema] = Field(description="Danh sách 4 chặng học (4 tuần)")

# ------------------------------------------------------------------
# 2. Dữ liệu đầu vào giả lập (Mock Data)
# ------------------------------------------------------------------

user_profile_json = """
{
    "current_score": 450,
    "target_score": 700,
    "time_left_weeks": 4,
    "strengths": ["Listening Part 1", "Reading Part 5 (Vocabulary)"],
    "weaknesses": [
        "Listening Part 3 (Conversations)", 
        "Reading Part 5 (Grammar - Relative Clauses, Tenses)",
        "Reading Part 7 (Time management, Double Passages)"
    ],
    "learning_style": "Cần bài tập ngắn, làm test thường xuyên."
}
"""

available_content = """
Dưới đây là danh sách các bài học/bài test khả dụng trong hệ thống:
- [LESSON] Grammar: Relative Clauses (ID: uuid-lesson-grammar-1)
- [LESSON] Grammar: Tenses (ID: uuid-lesson-grammar-2)
- [LESSON] Strategy: Part 3 Listening (ID: uuid-lesson-strategy-p3)
- [LESSON] Strategy: Time Management Part 7 (ID: uuid-lesson-strategy-p7)
- [PRACTICE] Mini Test Part 3 (ID: uuid-practice-p3)
- [PRACTICE] Vocab: Business Emails (ID: uuid-vocab-business-1)
- [TEST] Full Mock Test 1 (ID: uuid-test-mock-1)
"""

# ------------------------------------------------------------------
# 3. System Prompt
# ------------------------------------------------------------------

system_prompt = f"""
Bạn là một chuyên gia luyện thi TOEIC và AI Recommendation Engine.
Nhiệm vụ của bạn là tạo ra một lộ trình học cá nhân hóa cho học viên.
Bạn chỉ được phép sử dụng CÁC BÀI HỌC/BÀI TEST KHẢ DỤNG trong danh sách được cung cấp. Tuyệt đối không bịa ra reference_id.

DANH SÁCH CONTENT:
{available_content}

Hãy phân tích điểm mạnh, điểm yếu của User và sinh ra lộ trình học 4 chặng (4 tuần).
Mỗi chặng (module) cần giải quyết một lỗ hổng cụ thể.
"""

print("🚀 Đang gửi request tới OpenAI...")

# ------------------------------------------------------------------
# 4. Gọi OpenAI API sử dụng Structured Outputs
# ------------------------------------------------------------------
try:
    completion = client.chat.completions.create(
        model="gemini-3.6-flash", # Sử dụng Gemini model
        messages=[
            {"role": "system", "content": system_prompt + "\n\nBạn phải trả về output dưới định dạng JSON theo schema: " + json.dumps(LearningPathSchema.model_json_schema()) + " Tuyệt đối không trả về bất kỳ text nào ngoài JSON."},
            {"role": "user", "content": f"User Profile: {user_profile_json}"}
        ],
        response_format={"type": "json_object"}
    )

    # Lấy kết quả JSON
    learning_path_json = completion.choices[0].message.content
    
    print("\n✅ AI ĐÃ SINH LỘ TRÌNH THÀNH CÔNG:\n")
    print(learning_path_json)

except Exception as e:
    print(f"\n❌ Lỗi khi gọi OpenAI API: {str(e)}")
