import asyncio
import json
import os
import aio_pika
from pydantic import BaseModel, Field
from openai import AsyncOpenAI
import httpx

# Models (tương tự test_prompt.py)
class LearningPathTaskSchema(BaseModel):
    task_type: str = Field(description="Loại task: 'full_test', 'mini_test', 'part_practice', 'vocab_practice'")
    reference_id: str = Field(description="UUID thật của bài học/bài test lấy từ DANH SÁCH CONTENT")
    estimated_duration_minutes: int = Field(description="Thời gian dự kiến hoàn thành (phút)")

class LearningPathModuleSchema(BaseModel):
    title: str = Field(description="Tiêu đề chặng học")
    description: str = Field(description="Mô tả lý do AI đề xuất chặng học này")
    focus_tags: list[str] = Field(description="Danh sách các tags tập trung")
    tasks: list[LearningPathTaskSchema] = Field(description="Danh sách các bài tập")

class LearningPathSchema(BaseModel):
    ai_model_version: str = Field(description="Tên model đã dùng")
    modules: list[LearningPathModuleSchema] = Field(description="Danh sách các chặng học")

async def process_message(message: aio_pika.IncomingMessage):
    async with message.process():
        body = json.loads(message.body.decode())
        print(f"📥 Received event 'exam_goal.created': {body}", flush=True)

        user_id = body.get('data', {}).get('userId')
        goal_id = body.get('data', {}).get('goalId')
        target_score = body.get('data', {}).get('targetScore', 700)
        
        practice_svc_url = os.getenv('PRACTICE_SVC_URL', 'http://practice-svc:3003')
        content_svc_url = os.getenv('CONTENT_SVC_URL', 'http://content-svc:3002')

        try:
            async with httpx.AsyncClient() as http_client:
                # 1. Gọi practice-svc lấy Analytics
                analytics_res = await http_client.get(f'{practice_svc_url}/attempts/internal/user/{user_id}/analytics')
                if analytics_res.status_code == 200:
                    analytics = analytics_res.json()
                    current_score = analytics.get('current_score', 0)
                    strengths = analytics.get('strengths', ['Part 1', 'Part 5'])
                    weaknesses = analytics.get('weaknesses', ['Part 3', 'Part 7'])
                else:
                    current_score, strengths, weaknesses = 0, ['Part 1', 'Part 5'], ['Part 3', 'Part 7']
                
                user_profile_json = json.dumps({
                    "current_score": current_score,
                    "target_score": int(target_score),
                    "time_left_weeks": 4, # Giả sử fix 4 tuần cho mục tiêu
                    "strengths": strengths,
                    "weaknesses": weaknesses
                }, ensure_ascii=False)

                # 2. Gọi content-svc lấy list tests khả dụng
                tests_res = await http_client.get(f'{content_svc_url}/tests?status=published&limit=50')
                if tests_res.status_code == 200:
                    tests_data = tests_res.json().get('data', [])
                    available_content_list = []
                    for t in tests_data:
                        available_content_list.append(f"- [TEST - {t.get('type')}] {t.get('title')} (ID: {t.get('id')})")
                    available_content = "\n".join(available_content_list)
                    if not available_content:
                        available_content = "Không có bài test nào khả dụng."
                else:
                    available_content = "Lỗi khi lấy danh sách content."

        except Exception as e:
            print(f"❌ Lỗi khi lấy dữ liệu cho AI: {e}", flush=True)
            return

        system_prompt = f"Bạn là một chuyên gia luyện thi TOEIC.\nDANH SÁCH CONTENT (ID thật):\n{available_content}\nTuyệt đối chỉ sử dụng ID từ danh sách trên để sinh lộ trình học."

        # 2. Gọi Gemini
        api_key = os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY", "dummy")
        client = AsyncOpenAI(
            api_key=api_key,
            base_url="https://generativelanguage.googleapis.com/v1beta/openai/"
        )

        try:
            print("🚀 Gọi AI sinh lộ trình...", flush=True)
            completion = await client.chat.completions.create(
                model="gemini-3.6-flash",
                messages=[
                    {"role": "system", "content": system_prompt + "\n\nBạn phải trả về output dưới định dạng JSON theo schema: " + json.dumps(LearningPathSchema.model_json_schema())},
                    {"role": "user", "content": f"User Profile: {user_profile_json}"}
                ],
                response_format={"type": "json_object"}
            )
            learning_path_json = completion.choices[0].message.content
            print("✅ AI đã sinh xong!", flush=True)

            payload = json.loads(learning_path_json)
            payload['userId'] = user_id
            payload['goalId'] = goal_id
            payload['ai_model_version'] = 'gemini-3.6-flash'

            # 3. Gửi lại kết quả sang practice-svc

            async with httpx.AsyncClient() as http_client:
                res = await http_client.post(f'{practice_svc_url}/learning-paths/internal', json=payload)
                if res.status_code in [200, 201]:
                    print("✅ Đã lưu lộ trình vào practice-svc thành công!", flush=True)
                else:
                    print(f"❌ Lỗi lưu lộ trình: {res.text}", flush=True)

        except Exception as e:
            print(f"❌ Lỗi AI Consumer: {e}", flush=True)

async def main():
    connection = await aio_pika.connect_robust(os.getenv("RABBITMQ_URL", "amqp://localhost/"))
    channel = await connection.channel()
    
    # NestJS emit message dưới dạng pattern (mặc định)
    queue = await channel.declare_queue("ai_tasks_queue", durable=True)
    print("🐇 Đang lắng nghe RabbitMQ trên queue 'ai_tasks_queue'...", flush=True)

    await queue.consume(process_message)

    try:
        await asyncio.Future()
    finally:
        await connection.close()

if __name__ == "__main__":
    asyncio.run(main())
