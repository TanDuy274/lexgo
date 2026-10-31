"""F12 – Ghi nhận bài làm vào analytics (app/consumers/attempt_consumer.py: _handle, handle_message, _park_failed,
_parse_submitted_at, _normalize_grammar_ids, report_learning_path_progress).

Mỗi test là một ca UTCID trong scripts/testing/specs/F12.json (sheet F12_GhiNhanBaiLam của docs/testing/Lexgo_TestCase.xlsx);
sửa ca ở một bên thì sửa cả hai.

Session DB giả (FakeDb) giữ các bản ghi trong bộ nhớ; công thức năng lực (services/mastery.py) chạy thật. Giả lập:
repeated_exam_items, compute_mean_b (= 0), báo tiến độ lộ trình (practice-svc), thông báo Part yếu, kênh RabbitMQ.
Ca có Defect ID đánh dấu xfail(strict): CI không đỏ, sửa xong code thì test báo XPASS để gỡ đánh dấu.

Chạy: cd apps/analytics-svc && pytest tests/test_attempt_consumer.py -v
"""
import asyncio
import contextlib
import json
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace as NS

import pytest
from sqlalchemy.sql import operators
from sqlalchemy.sql.elements import TextClause

from app.consumers import attempt_consumer as consumer
from app.models.analytics import ScorePrediction, UserSkillStat
from app.models.mastery import AnswerEvent, QuestionCalibration, SkillMastery, SkillMasteryHistory

USER = "11111111-1111-4111-8111-111111111111"
ATTEMPT = "33333333-3333-4333-8333-333333333333"
Q = [f"aaaaaaaa-0000-4000-8000-{i:012d}" for i in range(20)]


# ─────────────── DB giả ───────────────

def _matches(obj, criterion) -> bool:
    """Đánh giá điều kiện SQLAlchemy dạng `Model.col == v` / `Model.col.is_(None)` trên object trong bộ nhớ."""
    value = getattr(obj, criterion.left.key)
    if criterion.operator is operators.is_:
        return value is None
    if criterion.operator is operators.eq:
        return value == criterion.right.value
    raise NotImplementedError(criterion.operator)


class FakeQuery:
    def __init__(self, rows):
        self.rows = rows

    def filter_by(self, **kw):
        return FakeQuery([r for r in self.rows if all(getattr(r, k) == v for k, v in kw.items())])

    def filter(self, *criteria):
        return FakeQuery([r for r in self.rows if all(_matches(r, c) for c in criteria)])

    def with_for_update(self):
        return self

    def first(self):
        return self.rows[0] if self.rows else None


class FakeDb:
    def __init__(self, claimed=True, existing=()):
        self.claimed = claimed
        self.rows = list(existing)  # bản ghi có sẵn trong DB trước khi xử lý
        self.added = []
        self.claims = []
        self.committed = self.rolled_back = self.closed = False

    def execute(self, stmt):
        if isinstance(stmt, TextClause):  # pg_advisory_xact_lock
            return None
        self.claims.append(stmt.compile().params)
        return NS(rowcount=1 if self.claimed else 0)

    def add(self, obj):
        self.added.append(obj)
        self.rows.append(obj)

    def flush(self):
        pass

    def query(self, model):
        return FakeQuery([r for r in self.rows if isinstance(r, model)])

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True

    def close(self):
        self.closed = True

    def of(self, model):
        return [o for o in self.added if isinstance(o, model)]

    def dims(self):
        return sorted((m.dimension_type, m.dimension_id) for m in self.of(SkillMastery))


@pytest.fixture
def env(monkeypatch):
    """Môi trường của consumer: DB giả, câu lặp lại, các lời gọi ra ngoài được ghi lại."""
    state = NS(db=FakeDb(), sessions=0, repeated=set(), repeated_calls=[], progress=[], notified=[])

    def session_local():
        state.sessions += 1
        return state.db

    def repeated_exam_items(_db, user_id, question_ids, before, exam_ids=None):
        state.repeated_calls.append({"question_ids": question_ids, "before": before, "exam_ids": exam_ids})
        return state.repeated

    async def report(user_id, attempt_id, scope, progress):
        state.progress.append({"user_id": user_id, "attempt_id": attempt_id, "scope": scope, "progress": progress})

    async def notify(user_id, attempt_id, weak):
        state.notified.append(weak)

    monkeypatch.setattr(consumer, "SessionLocal", session_local)
    monkeypatch.setattr(consumer, "repeated_exam_items", repeated_exam_items)
    monkeypatch.setattr(consumer, "compute_mean_b", lambda _db, _t, _i: 0.0)
    monkeypatch.setattr(consumer, "report_learning_path_progress", report)
    monkeypatch.setattr(consumer, "notify_weak_part", notify)
    return state


def answer(qid, part, correct, **over):
    return {
        "questionId": qid,
        "partId": part,
        "isCorrect": correct,
        "timeSpentSeconds": 20,
        "difficulty": "medium",
        "pool": "practice",
        "grammarTopicIds": [],
        "formatIds": [],
        **over,
    }


def event(answers, wrap=False, **over):
    data = {
        "userId": USER,
        "attemptId": ATTEMPT,
        "mode": "practice",
        "scope": "full",
        "submittedAt": "2026-10-30T03:00:00.000Z",
        "answers": answers,
        "scores": {"listeningScaled": 300, "readingScaled": 300, "totalScaled": 600},
        **over,
    }
    return {"pattern": "attempt.submitted", "data": data} if wrap else data


def handle(payload):
    asyncio.run(consumer._handle(NS(body=json.dumps(payload).encode())))


# ─────────────── _handle(): xử lý một bài nộp ───────────────

def test_utcid01_full_exam_updates_everything_once(env):
    """Bài Full test (bọc kiểu NestJS {pattern, data}) -> ghi đủ: sự kiện câu, độ khó câu, năng lực, dự đoán điểm."""
    handle(event([
        answer(Q[0], 1, True),
        answer(Q[1], 5, False, grammarTopicIds=[3]),
        answer(Q[2], 5, True, grammarTopicIds=[3]),
    ], wrap=True, mode="exam"))
    db = env.db

    assert db.committed and db.closed and not db.rolled_back
    assert db.claims == [{"attempt_id": uuid.UUID(ATTEMPT), "user_id": uuid.UUID(USER)}]
    events = db.of(AnswerEvent)
    assert [e.is_correct for e in events] == [True, False, True]
    assert all(e.submitted_at == datetime(2026, 10, 30, 3, 0) and e.mode == "exam" for e in events)
    assert [p.predicted_scores for p in db.of(ScorePrediction)] == [{"total": 600}]
    assert len(db.of(QuestionCalibration)) == 3
    assert all(c.n_responses == 1 for c in db.of(QuestionCalibration))
    assert db.dims() == [("grammar_topic", 3), ("part", 1), ("part", 5)]
    # Đúng 1 dòng lịch sử cho mỗi chiều năng lực của cả bài (không phải mỗi câu)
    assert sorted((h.dimension_type, h.dimension_id) for h in db.of(SkillMasteryHistory)) == db.dims()
    part5 = db.query(UserSkillStat).filter_by(part_id=5, grammar_topic_id=None, difficulty=None).first()
    assert (part5.total_attempts, part5.total_correct, part5.accuracy) == (2, 1, 50.0)
    [report] = env.progress
    assert {(p["dimensionType"], p["dimensionId"]): p["nAnswers"] for p in report["progress"]} == {
        ("part", 1): 1, ("part", 5): 2, ("grammar_topic", 3): 2,
    }


def test_utcid02_missing_user_id_is_ignored(env):
    handle(event([answer(Q[0], 5, True)], userId=None))
    assert env.sessions == 0
    assert env.progress == []


def test_utcid03_invalid_attempt_id_is_ignored(env):
    handle(event([answer(Q[0], 5, True)], attemptId="attempt-123"))
    assert env.sessions == 0


def test_utcid04_duplicate_message_is_skipped(env):
    """Message gửi lại (attempt đã xử lý) -> rollback, không ghi gì, không báo lộ trình lần nữa."""
    env.db.claimed = False
    handle(event([answer(Q[0], 5, True)], mode="exam"))
    db = env.db
    assert db.rolled_back and db.closed and not db.committed
    assert db.added == []
    assert env.progress == [] and env.notified == []


def test_utcid05_practice_mode_has_no_score_prediction(env):
    handle(event([answer(Q[0], 5, True)], mode="practice"))
    assert env.db.of(ScorePrediction) == []
    assert env.db.dims() == [("part", 5)]


def test_utcid06_exam_without_total_score_has_no_score_prediction(env):
    """Đề chỉ một kỹ năng (Mini Nghe): totalScaled = null -> không ghi dự đoán tổng điểm."""
    handle(event([answer(Q[0], 1, True)], mode="exam",
                 scores={"listeningScaled": 300, "readingScaled": None, "totalScaled": None}))
    assert env.db.of(ScorePrediction) == []
    assert env.db.committed


def test_utcid07_repeated_exam_item_is_logged_but_not_scored(env):
    """Làm lại đề đo: câu đã gặp vẫn lưu sự kiện nhưng không vào năng lực / độ khó / dự đoán điểm."""
    env.repeated = {uuid.UUID(Q[0])}
    handle(event([
        answer(Q[0], 1, True, pool="exam"),
        answer(Q[1], 5, True, pool="exam"),
    ], mode="exam"))
    db = env.db
    assert len(db.of(AnswerEvent)) == 2
    assert [str(c.question_id) for c in db.of(QuestionCalibration)] == [Q[1]]
    assert db.dims() == [("part", 5)]
    assert db.of(ScorePrediction) == []


def test_utcid08_grammar_topics_are_deduplicated_and_sorted(env):
    """grammarTopicIds [5, 3, 3, null] -> chiều 3 và 5; event cũ chỉ có grammarTopicId 7 -> chiều 7."""
    handle(event([
        answer(Q[0], 5, True, grammarTopicIds=[5, 3, 3, None]),
        {**answer(Q[1], 5, False), "grammarTopicIds": None, "grammarTopicId": 7},
    ]))
    db = env.db
    assert [e.grammar_topic_ids for e in db.of(AnswerEvent)] == [[3, 5], [7]]
    assert db.dims() == [("grammar_topic", 3), ("grammar_topic", 5), ("grammar_topic", 7), ("part", 5)]


def test_utcid09_listening_format_only_for_part_1_to_4(env):
    handle(event([
        answer(Q[0], 3, True, formatIds=[12, 11]),
        answer(Q[1], 5, True, formatIds=[9]),
    ]))
    assert env.db.dims() == [("listening_format", 11), ("listening_format", 12), ("part", 3), ("part", 5)]


def test_utcid10_answer_without_part_is_skipped(env):
    handle(event([answer(Q[0], None, True), answer(Q[1], 5, True)]))
    db = env.db
    assert [str(e.question_id) for e in db.of(AnswerEvent)] == [Q[1]]
    assert {s.part_id for s in db.of(UserSkillStat)} == {5}


def test_utcid11_invalid_question_id_counts_in_stats_only(env):
    """questionId sai dạng UUID -> vẫn tính vào thống kê Part (dashboard cũ), không vào năng lực."""
    handle(event([answer("cau-1", 5, True)]))
    db = env.db
    assert db.of(AnswerEvent) == []
    assert db.of(SkillMastery) == []
    stat = db.query(UserSkillStat).filter_by(part_id=5, difficulty=None).first()
    assert (stat.total_attempts, stat.total_correct) == (1, 1)


def test_utcid12_existing_skill_stat_is_accumulated(env):
    """Thống kê Part 5 đã có 4 câu / đúng 2 -> thêm 2 câu đúng 1 -> 6 / 3, độ chính xác 50%."""
    old = UserSkillStat(user_id=uuid.UUID(USER), part_id=5, grammar_topic_id=None, vocab_topic_id=None,
                        difficulty=None, total_attempts=4, total_correct=2, total_time_spent=100, accuracy=50)
    env.db = FakeDb(existing=[old])
    handle(event([answer(Q[0], 5, True), answer(Q[1], 5, False)]))
    assert (old.total_attempts, old.total_correct, old.total_time_spent, old.accuracy) == (6, 3, 140, 50.0)
    assert old not in env.db.added


def test_utcid13_pool_in_event_avoids_content_svc(env):
    """Mọi câu có pool -> truyền sẵn danh sách câu kho đề, không phải hỏi content-svc."""
    handle(event([answer(Q[0], 1, True, pool="exam"), answer(Q[1], 5, True, pool="practice")]))
    [call] = env.repeated_calls
    assert call["exam_ids"] == {uuid.UUID(Q[0])}
    assert call["before"] == datetime(2026, 10, 30, 3, 0)


def test_utcid14_event_without_pool_asks_content_svc(env):
    """Event cũ / script seed không có pool -> exam_ids = None (repeated_exam_items tự hỏi content-svc)."""
    handle(event([answer(Q[0], 1, True), {**answer(Q[1], 5, True), "pool": None}]))
    assert env.repeated_calls[0]["exam_ids"] is None


def test_utcid15_error_rolls_back_and_raises(env, monkeypatch):
    def broken(_db, _t, _i):
        raise RuntimeError("DB mất kết nối")

    monkeypatch.setattr(consumer, "compute_mean_b", broken)
    with pytest.raises(RuntimeError, match="DB mất kết nối"):
        handle(event([answer(Q[0], 5, True)]))
    db = env.db
    assert db.rolled_back and db.closed and not db.committed
    assert env.progress == []


def test_utcid16_weak_part_triggers_notification(env):
    """Bài 10 câu Part 5, đúng 2 (< 60%) -> gợi ý luyện Part 5; bài ngắn (UTCID01) thì không."""
    handle(event([answer(Q[i], 5, i < 2) for i in range(10)]))
    assert env.notified == [{"part_id": 5, "correct": 2, "total": 10}]


# ─────────────── handle_message() / _park_failed(): message lỗi ───────────────

class FakeMessage:
    def __init__(self, body=b'{"userId": "x"}'):
        self.body = body
        self.content_type = "application/json"

    @contextlib.asynccontextmanager
    async def process(self):
        yield  # aio-pika: lỗi bay ra khỏi khối -> nack(requeue=False)


@pytest.fixture
def channel(monkeypatch):
    published = []

    async def publish(message, routing_key):
        published.append((message, routing_key))

    ch = NS(default_exchange=NS(publish=publish), published=published)
    monkeypatch.setattr(consumer, "_channel", ch)
    return ch


def _fail_with(monkeypatch, err):
    async def broken(_message):
        raise err

    monkeypatch.setattr(consumer, "_handle", broken)


def test_utcid17_failed_message_is_parked(monkeypatch, channel):
    """Xử lý lỗi -> chép message sang attempt.submitted.failed (kèm lỗi, cắt 500 ký tự) rồi raise để nack."""
    _fail_with(monkeypatch, ValueError("x" * 1000))
    msg = FakeMessage()
    with pytest.raises(ValueError):
        asyncio.run(consumer.handle_message(msg))
    [(parked, routing_key)] = channel.published
    assert routing_key == "attempt.submitted.failed"
    assert parked.body == msg.body
    assert parked.headers["x-error"].startswith("ValueError: xxx")
    assert len(parked.headers["x-error"]) == 500
    assert "x-failed-at" in parked.headers


def test_utcid18_no_channel_still_raises(monkeypatch):
    monkeypatch.setattr(consumer, "_channel", None)
    _fail_with(monkeypatch, RuntimeError("lỗi"))
    with pytest.raises(RuntimeError):
        asyncio.run(consumer.handle_message(FakeMessage()))


def test_utcid19_park_failure_keeps_original_error(monkeypatch):
    async def publish(message, routing_key):
        raise ConnectionError("RabbitMQ mất kết nối")

    monkeypatch.setattr(consumer, "_channel", NS(default_exchange=NS(publish=publish)))
    _fail_with(monkeypatch, RuntimeError("lỗi gốc"))
    with pytest.raises(RuntimeError, match="lỗi gốc"):
        asyncio.run(consumer.handle_message(FakeMessage()))


# ─────────────── Hàm phụ ───────────────

def test_utcid20_submitted_at_z_is_utc():
    assert consumer._parse_submitted_at("2026-10-30T03:00:00.000Z") == datetime(2026, 10, 30, 3, 0)


@pytest.mark.xfail(strict=True, reason="DEF-F12-01: múi giờ +07:00 bị bỏ đi thay vì đổi sang UTC")
def test_utcid21_submitted_at_with_offset_is_converted_to_utc():
    assert consumer._parse_submitted_at("2026-10-30T10:00:00+07:00") == datetime(2026, 10, 30, 3, 0)


@pytest.mark.parametrize("value", [None, "", "30/10/2026"])
def test_utcid22_missing_or_invalid_submitted_at_uses_now(value):
    got = consumer._parse_submitted_at(value)
    assert abs(got - datetime.now(timezone.utc).replace(tzinfo=None)) < timedelta(seconds=5)


def test_utcid23_normalize_grammar_ids():
    assert consumer._normalize_grammar_ids({"grammarTopicIds": [5, 3, 3, None]}) == [3, 5]
    assert consumer._normalize_grammar_ids({"grammarTopicIds": [], "grammarTopicId": 7}) == [7]
    assert consumer._normalize_grammar_ids({}) == []


def test_utcid24_learning_path_report_error_is_swallowed(monkeypatch):
    """practice-svc không phản hồi -> chỉ ghi cảnh báo (bài đã commit, không được nack vì lỗi service khác)."""
    def down(_body):
        raise TimeoutError("timed out")

    monkeypatch.setattr(consumer, "_post_progress", down)
    asyncio.run(consumer.report_learning_path_progress(USER, ATTEMPT, "full", []))
