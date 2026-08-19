import asyncio
import json
import os
import aio_pika
from pydantic import BaseModel, Field
from openai import AsyncOpenAI
import httpx

# Models (tương tự test_prompt.py)
class LearningPathTaskSchema(BaseModel):
    task_type: str = Field(description="Loại task: 'lesson', 'mini_test', 'full_test', 'vocab_practice'")
    reference_id: str = Field(description="UUID giả lập của bài học/bài test")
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
        
        # 1. Gọi practice-svc lấy Pretest data (Mock data for now)
        user_profile_json = json.dumps({
            "current_score": 450,
            "target_score": int(target_score),
            "time_left_weeks": 4,
            "strengths": ["Listening Part 1"],
            "weaknesses": ["Reading Part 7"]
        })

        available_content = "Mock Content..." # Lấy từ content-svc

        system_prompt = f"Bạn là một chuyên gia luyện thi TOEIC.\nDANH SÁCH CONTENT: {available_content}\nSinh lộ trình học."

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
            practice_svc_url = os.getenv('PRACTICE_SVC_URL', 'http://practice-svc:3003')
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
