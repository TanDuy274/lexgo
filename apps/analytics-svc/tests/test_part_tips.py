"""Gợi ý Part yếu của một bài làm (app/services/part_tips.py)."""
from app.services.part_tips import weakest_part


def answers(part_id, correct, wrong):
    return [{"partId": part_id, "isCorrect": True}] * correct + [{"partId": part_id, "isCorrect": False}] * wrong


def test_bai_qua_ngan_khong_ket_luan():
    assert weakest_part(answers(5, 1, 5)) is None  # 6 câu < 10


def test_chon_part_dung_it_nhat():
    got = weakest_part(answers(2, 5, 0) + answers(5, 2, 4) + answers(7, 3, 3))
    assert got == {"part_id": 5, "correct": 2, "total": 6}


def test_khong_part_nao_yeu_thi_khong_gui():
    assert weakest_part(answers(5, 6, 1) + answers(7, 5, 2)) is None


def test_part_it_cau_khong_duoc_xet():
    # Part 1 chỉ 3 câu (< 4) dù sai hết; Part 5 đủ câu và ổn
    assert weakest_part(answers(1, 0, 3) + answers(5, 6, 1)) is None


def test_bang_nhau_chon_part_nhieu_cau_hon():
    got = weakest_part(answers(3, 2, 2) + answers(4, 3, 3))
    assert got["part_id"] == 4


def test_bo_qua_cau_khong_co_part():
    assert weakest_part([{"isCorrect": False}] * 12) is None
