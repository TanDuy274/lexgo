"""F3 – Phân tích lỗi sai (app/services/error_classification.py: classify_error, get_personal_median_time).

Mỗi test là một ca UTCID trong scripts/testing/specs/F3.json (sheet F3_PhanTichLoi của docs/testing/Lexgo_TestCase.xlsx);
sửa ca ở một bên thì sửa cả hai. Median thời gian ở các ca classify_error cố định 20 giây.

Chạy: cd apps/analytics-svc && pytest tests/test_error_classification.py -v
"""
import pytest

from app.services.error_classification import classify_error, get_personal_median_time

MEDIAN = 20.0

CLASSIFY_CASES = [
    # (UTCID, đúng?, giây, mastery trước khi làm, loại lỗi)
    ("UTCID01", False, 9, 80.0, "guess_careless"),
    ("UTCID02", False, 10, 80.0, "slip"),            # = 0,5 × median: chưa tính là quá nhanh
    ("UTCID03", False, 20, 80.0, "slip"),
    ("UTCID04", False, 30, 80.0, "slip"),            # = 1,5 × median: chưa tính là quá chậm
    ("UTCID05", False, 31, 80.0, "knowledge_gap"),
    ("UTCID06", False, 20, 40.0, "knowledge_gap"),
    ("UTCID07", False, 20, 49.9, "knowledge_gap"),
    ("UTCID08", False, 20, 50.0, "slip"),
    ("UTCID09", False, 20, None, "slip"),            # chưa có mastery: chỉ xét thời gian
    ("UTCID10", True, 20, 80.0, None),
    ("UTCID11", True, 30, 80.0, None),
    ("UTCID12", True, 31, 80.0, "slow_correct"),
    ("UTCID13", False, 9, 40.0, "guess_careless"),   # quá nhanh được xét trước mastery thấp
    ("UTCID14", True, 5, 80.0, None),                # đúng và nhanh: không phải lỗi
]


@pytest.mark.parametrize("is_correct,seconds,mastery,expected",
                         [c[1:] for c in CLASSIFY_CASES], ids=[c[0] for c in CLASSIFY_CASES])
def test_classify_error(is_correct, seconds, mastery, expected):
    assert classify_error(is_correct, seconds, MEDIAN, mastery) == expected


class FakeQuery:
    """Giả Session.query(...): .filter() trả lại chính nó (gọi nối nhiều lần), .all() trả danh sách tuple."""

    def __init__(self, times):
        self.times = times
        self.filters = []

    def filter(self, *criteria):
        self.filters.append(criteria)
        return self

    def all(self):
        return [(t,) for t in self.times]


class FakeSession:
    def __init__(self, times):
        self.q = FakeQuery(times)

    def query(self, *_cols):
        return self.q


def test_utcid15_less_than_5_answers_uses_default_for_part():
    db = FakeSession([12, 18, 25, 40])
    assert get_personal_median_time(db, "u1", 5) == 30.0
    assert len(db.q.filters) == 1


def test_utcid16_5_answers_uses_personal_median():
    db = FakeSession([12, 18, 25, 40, 60])
    assert get_personal_median_time(db, "u1", 5) == 25.0


def test_utcid17_excludes_current_attempt():
    db = FakeSession([10, 14, 16, 22, 26, 40])  # DB đã loại attempt đang xét
    assert get_personal_median_time(db, "u1", 3, exclude_attempt_id="a1") == 19.0
    # Chuỗi filter 2 lần: (user, Part) rồi attempt_id != attempt đang xét
    assert len(db.q.filters) == 2
    (exclude,) = db.q.filters[1]
    assert "attempt_id !=" in str(exclude)


def test_utcid18_unknown_part_without_history_uses_30():
    assert get_personal_median_time(FakeSession([]), "u1", 9) == 30.0


def test_utcid19_none_times_are_dropped_before_counting():
    # 6 bản ghi nhưng 2 bản ghi thiếu thời gian → chỉ còn 4 → chưa đủ 5, dùng mốc Part 1 (8 giây)
    db = FakeSession([5, None, 7, 9, None, 11])
    assert get_personal_median_time(db, "u1", 1) == 8.0
