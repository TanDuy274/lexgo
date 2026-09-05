"""
Consumer lắng nghe queue "attempt.submitted" do practice-svc publish mỗi khi user nộp bài.
Chạy riêng process này (không chung process với uvicorn) — xem hướng dẫn chạy ở cuối file.

    python -m app.consumers.attempt_consumer
"""
import asyncio
import json
import logging
import uuid

import aio_pika
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.analytics import ScorePrediction, UserSkillStat

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("attempt_consumer")

QUEUE_NAME = "attempt.submitted"


async def handle_message(message: aio_pika.IncomingMessage):
    async with message.process():
        payload = json.loads(message.body)
        
        # NestJS RMQ messages usually wrap payload in {"pattern": "...", "data": {...}}
        if "data" in payload and isinstance(payload["data"], dict):
            data = payload["data"]
        else:
            data = payload
            
        logger.info("Nhận sự kiện attempt.submitted: %s", data)
        
        user_id_str = data.get('userId')
        mode = data.get('mode')
        scores = data.get('scores', {})
        
        if not user_id_str:
            logger.warning("Không có userId trong payload, bỏ qua event.")
            return
            
        try:
            user_id = uuid.UUID(user_id_str)
        except ValueError:
            return

        db: Session = SessionLocal()
        try:
            total_score = 0
            if mode in ['full_test', 'mini_test', 'exam'] and scores:
                total_score = scores.get('totalScaled', 0)
            
            predicted_score = total_score
            
            # 1. Update Score Prediction
            prediction = ScorePrediction(
                user_id=user_id,
                predicted_scores={"total": predicted_score},
                model_version="v1_heuristic"
            )
            db.add(prediction)
            
            # 2. Update UserSkillStats
            answers = data.get('answers', [])
            stats_map = {} # (part_id, grammar_id, vocab_id) -> {total: X, correct: Y}
            
            for ans in answers:
                part_id = ans.get('partId')
                if part_id is None:
                    continue
                grammar_id = ans.get('grammarTopicId')
                vocab_id = ans.get('vocabTopicId')
                difficulty = ans.get('difficulty')
                is_correct = ans.get('isCorrect', False)
                time_spent = ans.get('timeSpentSeconds', 0)
                
                # We track combinations of (part_id, grammar_id, vocab_id, difficulty)
                # To avoid combinatorial explosion, we track them independently:
                # 1. Base Part stat
                keys_to_track = [(part_id, None, None, None)]
                
                # 2. Grammar stat (independent of difficulty)
                if grammar_id:
                    keys_to_track.append((part_id, grammar_id, None, None))
                    
                # 3. Vocab stat (independent of difficulty)
                if vocab_id:
                    keys_to_track.append((part_id, None, vocab_id, None))
                    
                # 4. Difficulty stat (independent of grammar/vocab)
                if difficulty:
                    keys_to_track.append((part_id, None, None, difficulty))
                    
                for key in keys_to_track:
                    if key not in stats_map:
                        stats_map[key] = {'total': 0, 'correct': 0, 'time': 0}
                    stats_map[key]['total'] += 1
                    stats_map[key]['time'] += time_spent
                    if is_correct:
                        stats_map[key]['correct'] += 1
            
            for key, stat in stats_map.items():
                p_id, g_id, v_id, diff = key
                
                # Build filter query dynamically because checking for NULL is different
                query = db.query(UserSkillStat).filter(
                    UserSkillStat.user_id == user_id, 
                    UserSkillStat.part_id == p_id
                )
                if g_id:
                    query = query.filter(UserSkillStat.grammar_topic_id == g_id)
                else:
                    query = query.filter(UserSkillStat.grammar_topic_id.is_(None))
                    
                if v_id:
                    query = query.filter(UserSkillStat.vocab_topic_id == v_id)
                else:
                    query = query.filter(UserSkillStat.vocab_topic_id.is_(None))
                    
                if diff:
                    query = query.filter(UserSkillStat.difficulty == diff)
                else:
                    query = query.filter(UserSkillStat.difficulty.is_(None))
                    
                user_stat = query.first()
                if user_stat:
                    user_stat.total_attempts += stat['total']
                    user_stat.total_correct += stat['correct']
                    user_stat.total_time_spent = (user_stat.total_time_spent or 0) + stat['time']
                else:
                    user_stat = UserSkillStat(
                        user_id=user_id,
                        part_id=p_id,
                        grammar_topic_id=g_id,
                        vocab_topic_id=v_id,
                        difficulty=diff,
                        total_attempts=stat['total'],
                        total_correct=stat['correct'],
                        total_time_spent=stat['time']
                    )
                    db.add(user_stat)
                
                # Cập nhật accuracy
                if user_stat.total_attempts > 0:
                    user_stat.accuracy = (user_stat.total_correct / user_stat.total_attempts) * 100
                else:
                    user_stat.accuracy = 0
                    
            db.commit()
            logger.info("Đã cập nhật ScorePrediction & UserSkillStat cho user %s", user_id)
        except Exception as e:
            logger.error(f"Lỗi khi lưu DB: {e}")
            db.rollback()
        finally:
            db.close()


async def start_consumer():
    for _ in range(10):
        try:
            connection = await aio_pika.connect_robust(settings.rabbitmq_url)
            break
        except Exception as e:
            logger.warning("RabbitMQ connection failed, retrying in 5s... (%s)", e)
            await asyncio.sleep(5)
    else:
        raise Exception("Failed to connect to RabbitMQ after 10 retries")
        
    channel = await connection.channel()
    await channel.set_qos(prefetch_count=10)
    queue = await channel.declare_queue(QUEUE_NAME, durable=True)
    await queue.consume(handle_message)
    logger.info("Đang lắng nghe queue '%s'...", QUEUE_NAME)
    return connection


async def main():
    conn = await start_consumer()
    try:
        await asyncio.Future()  # chạy mãi mãi
    finally:
        await conn.close()

if __name__ == "__main__":
    asyncio.run(main())
