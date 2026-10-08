"""Dạng câu Part 2 theo câu chữ (app/services/part2_formats.py).

Bảng ví dụ dùng CHUNG với content-svc (src/modules/questions/listening-formats.spec.ts): hai bản luật phải cho cùng
kết quả. Sửa luật ở một bên thì sửa bảng ở cả hai bên.

Chạy: cd apps/ai-svc && pytest tests -v
"""
import pytest

from app.services.part2_formats import P2_FORMATS, part2_format

CASES = [
    ("Where is the meeting being held?", "wh-question"),
    ("Mr. Thomas, where is the printer?", "wh-question"),
    ("Do you have the quarterly report?", "yes-no-question"),
    ("You're coming to the seminar, aren't you?", "tag-negative-question"),
    ("Haven't you finished the invoice yet?", "tag-negative-question"),
    ("Would you like tea or coffee?", "choice-question"),
    ("Is the store open or closed?", "choice-question"),
    ("Could you send me the file?", "request-suggestion"),
    ("Why don't we take a break?", "request-suggestion"),
    ("Let's start the meeting.", "request-suggestion"),
    ("The projector is broken.", "statement"),
]


@pytest.mark.parametrize("content,expected", CASES)
def test_part2_format(content, expected):
    assert part2_format(content) == expected


def test_only_returns_part2_formats():
    assert {part2_format(c) for c, _ in CASES} <= set(P2_FORMATS)
