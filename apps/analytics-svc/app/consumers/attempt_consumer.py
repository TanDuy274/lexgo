"""
Consumer lắng nghe queue "attempt.submitted" do practice-svc publish mỗi khi user nộp bài.
Chạy riêng process này (không chung process với uvicorn) — xem hướng dẫn chạy ở cuối file.

    python -m app.consumers.attempt_consumer

Mỗi event được xử lý theo thứ tự:
  1. F2 — claim attemptId (idempotency): attempt đã xử lý rồi thì bỏ qua, ack bình thường.
  2. F1 — logic dashboard cũ (ScorePrediction/UserSkillStat), chỉ ghi ScorePrediction khi
     mode=exam & scope=full & có câu trả lời thật.
  3. M — engine năng lực mới: answer_events, question_calibration, skill_mastery,
     skill_mastery_history (xem app/services/mastery.py cho công thức).
Lỗi ở bất kỳ bước nào -> rollback + raise, để aio-pika tự nack(requeue=False) thay vì âm
thầm ack một message đã xử lý thất bại (bug cũ).
"""
import asyncio
import json
import logging
import urllib.request
import uuid
from datetime import datetime, timezone

import aio_pika
from aio_pika.abc import AbstractChannel
from sqlalchemy import text
from sqlalchemy.orm import Session
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.analytics import ScorePrediction, UserSkillStat
from app.models.mastery import (
    AnswerEvent,
    SkillMastery,
    SkillMasteryHistory,
    QuestionCalibration,
    ProcessedAttempt,
)
from app.services import mastery
from app.services.notifier import notify_weak_part
from app.services.part_tips import weakest_part
from app.services.aggregates import LISTENING_FORMAT, compute_mean_b, listening_format_ids, repeated_exam_items

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("attempt_consumer")

QUEUE_NAME = "attempt.submitted"
# Message xử lý lỗi được giữ ở đây (thay vì bị bỏ hẳn) để xem lỗi và chạy lại sau khi sửa
FAILED_QUEUE = f"{QUEUE_NAME}.failed"
_channel: AbstractChannel | None = None
PROGRESS_TIMEOUT_SECONDS = 3


def _post_progress(body: dict) -> dict:
    req = urllib.request.Request(
        f"{settings.practice_svc_url}/learning-paths/internal/progress",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "x-internal-secret": settings.internal_secret},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=PROGRESS_TIMEOUT_SECONDS) as res:
        return json.loads(res.read() or b"{}")


async def report_learning_path_progress(user_id, attempt_id, scope, progress: list[dict]):
    """C4 (docs/api-contracts/adaptive-path.md): báo mastery SAU cập nhật cho practice-svc để
    đánh dấu task lộ trình đạt mục tiêu. Gọi sau khi đã commit; lỗi chỉ log, không raise
    (message đã xử lý xong, không được nack vì lỗi ở service khác)."""
    body = {"userId": str(user_id), "attemptId": str(attempt_id), "scope": scope, "mastery": progress}
    try:
        res = await asyncio.to_thread(_post_progress, body)
        if res.get("completedTaskIds") or res.get("moduleCompleted"):
            logger.info("Lộ trình của user %s sau attempt %s: %s", user_id, attempt_id, res)
    except Exception as e:
        logger.warning("Không báo được tiến độ lộ trình cho attempt %s: %s", attempt_id, e)


def _parse_submitted_at(value) -> datetime:
    if value:
        try:
            dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
            # Cột TIMESTAMP WITHOUT TIME ZONE lưu giờ UTC: có múi giờ thì đổi sang UTC trước khi bỏ tzinfo
            # (DEF-F12-01: trước đây bỏ thẳng +07:00 nên 10:00 giờ VN bị lưu thành 10:00 UTC, lệch 7 tiếng)
            if dt.tzinfo is not None:
                dt = dt.astimezone(timezone.utc)
            return dt.replace(tzinfo=None)
        except ValueError:
            pass
    return datetime.utcnow()


def _normalize_grammar_ids(ans: dict) -> list[int]:
    ids = ans.get("grammarTopicIds")
    if not ids:
        single = ans.get("grammarTopicId")
        ids = [single] if single else []
    return sorted({g for g in ids if g is not None})


def _normalize_vocab_ids(ans: dict) -> list[int]:
    ids = ans.get("vocabTopicIds")
    if not ids:
        single = ans.get("vocabTopicId")
        ids = [single] if single else []
    return sorted({v for v in ids if v is not None})


async def handle_message(message: aio_pika.IncomingMessage):
    async with message.process():
        try:
            await _handle(message)
        except Exception as e:
            # Giữ lại message ở queue riêng rồi raise để process() nack(requeue=False):
            # không lặp lỗi mãi, cũng không mất bài (chạy lại: python -m app.consumers.replay_failed)
            await _park_failed(message, e)
            raise


async def _park_failed(message: aio_pika.IncomingMessage, err: Exception) -> None:
    if _channel is None:
        return
    try:
        await _channel.default_exchange.publish(
            aio_pika.Message(
                body=message.body,
                content_type=message.content_type,
                delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                headers={
                    "x-error": f"{type(err).__name__}: {err}"[:500],
                    "x-failed-at": datetime.now(timezone.utc).isoformat(),
                },
            ),
            routing_key=FAILED_QUEUE,
        )
        logger.error("Message attempt.submitted lỗi, đã chuyển sang queue %s", FAILED_QUEUE)
    except Exception as e:
        logger.error("Không chuyển được message lỗi sang %s: %s", FAILED_QUEUE, e)


async def _handle(message: aio_pika.IncomingMessage):
    payload = json.loads(message.body)

    # NestJS RMQ messages usually wrap payload in {"pattern": "...", "data": {...}}
    if "data" in payload and isinstance(payload["data"], dict):
        data = payload["data"]
    else:
        data = payload

    logger.info("Nhận sự kiện attempt.submitted: %s", data)

    user_id_str = data.get("userId")
    attempt_id_str = data.get("attemptId")
    mode = data.get("mode")
    scope = data.get("scope")
    scores = data.get("scores") or {}
    answers = data.get("answers") or []
    submitted_at = _parse_submitted_at(data.get("submittedAt"))

    if not user_id_str or not attempt_id_str:
        logger.warning("Thiếu userId/attemptId trong payload, bỏ qua event.")
        return

    try:
        user_id = uuid.UUID(user_id_str)
        attempt_id = uuid.UUID(attempt_id_str)
    except ValueError:
        logger.warning(
            "userId/attemptId không hợp lệ, bỏ qua event: %s / %s",
            user_id_str,
            attempt_id_str,
        )
        return

    db: Session = SessionLocal()
    try:
        # Khoá cùng key với POST /admin/recompute — 2 luồng ghi mastery không được
        # xen kẽ nhau (recompute xoá/replay toàn cục question_calibration).
        db.execute(
            text("SELECT pg_advisory_xact_lock(hashtext('analytics_mastery_write')::bigint)")
        )

        # ---- F2: idempotency — claim attemptId trước khi làm bất cứ điều gì khác ----
        claim = db.execute(
            pg_insert(ProcessedAttempt)
            .values(attempt_id=attempt_id, user_id=user_id)
            .on_conflict_do_nothing(index_elements=["attempt_id"])
        )
        if claim.rowcount == 0:
            db.rollback()
            logger.info(
                "Attempt %s đã được xử lý trước đó, bỏ qua (idempotent).",
                attempt_id,
            )
            return

        # Câu đề đo đã gặp ở lượt trước (làm lại đề đo): lưu answer_events nhưng không vào θ / độ khó /
        # dự đoán điểm — chỉ tính lần đầu gặp câu (aggregates.repeated_exam_items)
        question_ids = []
        known_exam: set = set()
        for ans in answers:
            try:
                qid = uuid.UUID(str(ans.get("questionId")))
            except ValueError:
                continue
            question_ids.append(qid)
            if ans.get("pool") == "exam":
                known_exam.add(qid)
        # Event mang `pool` (practice-svc lấy lúc chấm) → khỏi hỏi content-svc; event cũ / script seed
        # không có thì hỏi (lỗi → raise → message vào queue .failed, chạy lại sau)
        has_pool = bool(answers) and all(ans.get("pool") for ans in answers)
        repeated = repeated_exam_items(db, user_id, question_ids, submitted_at,
                                       exam_ids=known_exam if has_pool else None)
        if repeated:
            logger.info(
                "Attempt %s làm lại %d câu đề đo đã gặp: không tính vào năng lực.",
                attempt_id,
                len(repeated),
            )

        # ---- F1: ScorePrediction (dashboard cũ) — chỉ ghi cho bài exam/full có câu trả lời,
        # không ghi cho lượt làm lại đề đo (điểm bị thổi lên) ----
        # totalScaled = None khi đề chỉ có một kỹ năng (Mini Nghe / Mini Đọc)
        if (mode == "exam" and scope == "full" and answers and scores and not repeated
                and scores.get("totalScaled") is not None):
            prediction = ScorePrediction(
                user_id=user_id,
                predicted_scores={"total": scores["totalScaled"]},
                model_version="v1_heuristic",
            )
            db.add(prediction)

        # ---- UserSkillStat (dashboard cũ) + M (engine năng lực mới), 1 lượt duyệt answers ----
        stats_map: dict[tuple, dict] = {}
        touched_dimensions: set[tuple[str, int]] = set()
        # Số câu CỦA BÀI NÀY theo từng chiều — dùng cho độ trôi năng lực theo bài
        # (mastery.attempt_drift) và cho C4 (chỉ tính lượt luyện khi đủ câu)
        answers_per_dim: dict[tuple[str, int], int] = {}

        for ans in answers:
            part_id = ans.get("partId")
            if part_id is None:
                continue

            grammar_ids = _normalize_grammar_ids(ans)
            format_ids = sorted({int(f) for f in (ans.get("formatIds") or []) if isinstance(f, int) or str(f).isdigit()})
            # Mọi chủ đề từ vựng của câu (event cũ chỉ có vocabTopicId = chủ đề đầu tiên)
            vocab_ids = _normalize_vocab_ids(ans)
            difficulty = ans.get("difficulty")
            is_correct = bool(ans.get("isCorrect", False))
            time_spent = ans.get("timeSpentSeconds", 0)
            y = 1 if is_correct else 0

            # -- F5: UserSkillStat combos, giờ lặp qua TỪNG topic trong mảng thay vì 1 topic --
            keys_to_track = [(part_id, None, None, None)]
            for gid in grammar_ids:
                keys_to_track.append((part_id, gid, None, None))
            for vid in vocab_ids:
                keys_to_track.append((part_id, None, vid, None))
            if difficulty:
                keys_to_track.append((part_id, None, None, difficulty))

            for key in keys_to_track:
                if key not in stats_map:
                    stats_map[key] = {"total": 0, "correct": 0, "time": 0}
                stats_map[key]["total"] += 1
                stats_map[key]["time"] += time_spent
                if is_correct:
                    stats_map[key]["correct"] += 1

            # -- M: engine năng lực mới — cần questionId hợp lệ --
            question_id_str = ans.get("questionId")
            if not question_id_str:
                continue
            try:
                question_id = uuid.UUID(question_id_str)
            except ValueError:
                continue

            c = mastery.c_for_part(part_id)

            db.add(
                AnswerEvent(
                    user_id=user_id,
                    attempt_id=attempt_id,
                    question_id=question_id,
                    part_id=part_id,
                    grammar_topic_ids=grammar_ids,
                    format_ids=format_ids,
                    difficulty=difficulty,
                    is_correct=is_correct,
                    time_spent_seconds=time_spent,
                    mode=mode,
                    submitted_at=submitted_at,
                )
            )

            if question_id in repeated:
                continue

            calib = (
                db.query(QuestionCalibration)
                .filter_by(question_id=question_id)
                .with_for_update()
                .first()
            )
            if calib is None:
                calib = QuestionCalibration(
                    question_id=question_id,
                    b=mastery.init_b(difficulty),
                    n_responses=0,
                    n_correct=0,
                )
                db.add(calib)
                db.flush()
            b_before = float(calib.b)

            # Khoá part-row trước, rồi topic-row theo thứ tự dimension_id tăng dần
            # (grammar_ids đã sorted) — tránh deadlock khi 2 message chạm cùng user.
            part_row = (
                db.query(SkillMastery)
                .filter_by(user_id=user_id, dimension_type="part", dimension_id=part_id)
                .with_for_update()
                .first()
            )
            if part_row is None:
                part_row = SkillMastery(
                    user_id=user_id,
                    dimension_type="part",
                    dimension_id=part_id,
                    theta=0,
                    se=None,
                    n_answers=0,
                )
                db.add(part_row)
                db.flush()

            # p tính 1 lần từ part-theta để update b (đúng 1 lần/câu). θ của part và của
            # từng topic đều cập nhật bằng b_before (độ khó câu hỏi TRƯỚC khi bị update bởi
            # chính câu trả lời này), mỗi chiều dùng θ/SE riêng của nó.
            p_part = mastery.prob(float(part_row.theta), b_before, c)

            calib.b = mastery.update_b(b_before, calib.n_responses, y, p_part)
            calib.n_responses += 1
            calib.n_correct += y

            prev_se = float(part_row.se) if part_row.se is not None else None
            part_row.theta, part_row.se = mastery.update_theta_se(
                float(part_row.theta), prev_se, y, b_before, c,
                mastery.attempt_drift(answers_per_dim.get(("part", part_id), 0)),
            )
            part_row.n_answers += 1
            touched_dimensions.add(("part", part_id))
            answers_per_dim[("part", part_id)] = answers_per_dim.get(("part", part_id), 0) + 1

            for gid in grammar_ids:
                topic_row = (
                    db.query(SkillMastery)
                    .filter_by(
                        user_id=user_id,
                        dimension_type="grammar_topic",
                        dimension_id=gid,
                    )
                    .with_for_update()
                    .first()
                )
                if topic_row is None:
                    topic_row = SkillMastery(
                        user_id=user_id,
                        dimension_type="grammar_topic",
                        dimension_id=gid,
                        theta=0,
                        se=None,
                        n_answers=0,
                    )
                    db.add(topic_row)
                    db.flush()

                prev_se_topic = (
                    float(topic_row.se) if topic_row.se is not None else None
                )
                topic_row.theta, topic_row.se = mastery.update_theta_se(
                    float(topic_row.theta), prev_se_topic, y, b_before, c,
                    mastery.attempt_drift(answers_per_dim.get(("grammar_topic", gid), 0)),
                )
                topic_row.n_answers += 1
                touched_dimensions.add(("grammar_topic", gid))
                answers_per_dim[("grammar_topic", gid)] = answers_per_dim.get(("grammar_topic", gid), 0) + 1

            # Năng lực Listening theo dạng câu (Part 1–4): cùng cách cập nhật như chủ đề, khóa theo id tăng dần
            for fid in listening_format_ids(part_id, format_ids):
                key = (LISTENING_FORMAT, fid)
                fmt_row = (
                    db.query(SkillMastery)
                    .filter_by(user_id=user_id, dimension_type=LISTENING_FORMAT, dimension_id=fid)
                    .with_for_update()
                    .first()
                )
                if fmt_row is None:
                    fmt_row = SkillMastery(
                        user_id=user_id, dimension_type=LISTENING_FORMAT, dimension_id=fid,
                        theta=0, se=None, n_answers=0,
                    )
                    db.add(fmt_row)
                    db.flush()
                fmt_row.theta, fmt_row.se = mastery.update_theta_se(
                    float(fmt_row.theta), float(fmt_row.se) if fmt_row.se is not None else None, y, b_before, c,
                    mastery.attempt_drift(answers_per_dim.get(key, 0)),
                )
                fmt_row.n_answers += 1
                touched_dimensions.add(key)
                answers_per_dim[key] = answers_per_dim.get(key, 0) + 1

        # -- Ghi UserSkillStat (dashboard cũ), không đổi hành vi ngoài việc grammar giờ
        # lặp qua mảng thay vì chỉ 1 topic --
        for key, stat in stats_map.items():
            p_id, g_id, v_id, diff = key

            query = db.query(UserSkillStat).filter(
                UserSkillStat.user_id == user_id,
                UserSkillStat.part_id == p_id,
            )
            query = query.filter(
                UserSkillStat.grammar_topic_id == g_id
                if g_id
                else UserSkillStat.grammar_topic_id.is_(None)
            )
            query = query.filter(
                UserSkillStat.vocab_topic_id == v_id
                if v_id
                else UserSkillStat.vocab_topic_id.is_(None)
            )
            query = query.filter(
                UserSkillStat.difficulty == diff
                if diff
                else UserSkillStat.difficulty.is_(None)
            )

            user_stat = query.first()
            if user_stat:
                user_stat.total_attempts += stat["total"]
                user_stat.total_correct += stat["correct"]
                user_stat.total_time_spent = (user_stat.total_time_spent or 0) + stat["time"]
            else:
                user_stat = UserSkillStat(
                    user_id=user_id,
                    part_id=p_id,
                    grammar_topic_id=g_id,
                    vocab_topic_id=v_id,
                    difficulty=diff,
                    total_attempts=stat["total"],
                    total_correct=stat["correct"],
                    total_time_spent=stat["time"],
                )
                db.add(user_stat)

            user_stat.accuracy = (
                (user_stat.total_correct / user_stat.total_attempts) * 100
                if user_stat.total_attempts > 0
                else 0
            )

        # -- Snapshot skill_mastery_history: đúng 1 dòng/chiều năng lực đã đụng tới
        # trong CẢ attempt này (không phải mỗi câu) --
        db.flush()
        progress: list[dict] = []
        for dim_type, dim_id in touched_dimensions:
            row = (
                db.query(SkillMastery)
                .filter_by(
                    user_id=user_id, dimension_type=dim_type, dimension_id=dim_id
                )
                .first()
            )
            mean_b = compute_mean_b(db, dim_type, dim_id)
            theta_value = float(row.theta)
            pct_after = mastery.mastery_pct(theta_value, mean_b)
            progress.append({
                "dimensionType": dim_type,
                "dimensionId": dim_id,
                "masteryPct": round(pct_after, 1),  # = after_pct của báo cáo sau bài
                "nAnswers": answers_per_dim.get((dim_type, dim_id), 0),
            })
            db.add(
                SkillMasteryHistory(
                    user_id=user_id,
                    dimension_type=dim_type,
                    dimension_id=dim_id,
                    theta=theta_value,
                    se=row.se,
                    mastery_pct=pct_after,
                    n_answers=row.n_answers,
                    attempt_id=attempt_id,
                    snapshot_at=submitted_at,
                )
            )

        db.commit()
        logger.info(
            "Đã xử lý attempt %s cho user %s (dashboard cũ + mastery).",
            attempt_id,
            user_id,
        )
    except Exception as e:
        logger.error(f"Lỗi khi xử lý attempt {attempt_id}: {e}", exc_info=True)
        db.rollback()
        raise  # để message.process() tự nack(requeue=False), không âm thầm ack lỗi
    finally:
        db.close()

    # Ngoài try: chỉ tới đây khi attempt vừa được commit lần đầu (trùng / lỗi đã return / raise).
    # Gọi cả khi progress rỗng để practice-svc kiểm tra đóng chặng có task full/mini test.
    await report_learning_path_progress(user_id, attempt_id, scope, progress)
    # Gợi ý luyện thêm khi bài có một Part yếu rõ rệt (thông báo ở chuông; lỗi chỉ log)
    weak = weakest_part(answers)
    if weak:
        await notify_weak_part(user_id, attempt_id, weak)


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

    global _channel
    channel = await connection.channel()
    await channel.set_qos(prefetch_count=10)
    queue = await channel.declare_queue(QUEUE_NAME, durable=True)
    await channel.declare_queue(FAILED_QUEUE, durable=True)
    _channel = channel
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
