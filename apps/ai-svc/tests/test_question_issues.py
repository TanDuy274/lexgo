"""F13 – Kiểm câu hỏi AI sinh (app/services/question_generator.py: question_issues, group_issues, _listening_issues).

Mỗi test là một ca UTCID trong scripts/testing/specs/F13.json (sheet F13_KiemCauAISinh của docs/testing/Lexgo_TestCase.xlsx);
sửa ca ở một bên thì sửa cả hai. Câu / nhóm câu dựng sẵn ở dạng LLM trả về (QuestionLLM, PassageWithQuestionsLLM);
không gọi LLM. Ca có Defect ID đánh dấu xfail(strict): CI không đỏ, sửa xong code thì test báo XPASS để gỡ đánh dấu.

Chạy: cd apps/ai-svc && pytest tests/test_question_issues.py -v
"""
import pytest

from app.schemas.generation import ChoiceLLM, GraphicLLM, PassageWithQuestionsLLM, QuestionLLM
from app.services.question_generator import group_issues, question_issues

GRAMMAR = {"verb-tense", "passive-voice"}
P4_TYPES = {"announcement", "advertisement", "telephone-message"}


def choices(*contents, correct=0):
    return [ChoiceLLM(label="ABCD"[i], content=c, is_correct=i == correct) for i, c in enumerate(contents)]


def q(content, chs, formats=(), grammar=()):
    return QuestionLLM(content=content, difficulty="medium", choices=chs, question_format_codes=list(formats),
                       grammar_topic_codes=list(grammar))


def p5(content="The report ------- by Friday.", chs=None, **kw):
    return q(content, chs or choices("will be submitted", "submitting", "submit", "to submit"),
             formats=kw.pop("formats", ["grammar"]), grammar=kw.pop("grammar", ["passive-voice"]))


def words(n, word="staff"):
    return " ".join([word] * n)


# ─────────────── question_issues(): từng câu ───────────────

def test_utcid01_valid_part5_question_has_no_issue():
    assert question_issues(p5(), "P5", None, GRAMMAR) == []


def test_utcid02_part5_with_3_choices():
    item = p5(chs=choices("will be submitted", "submitting", "submit"))
    assert question_issues(item, "P5", None, GRAMMAR) == ["Part 5 cần 4 đáp án (có 3)."]


def test_utcid03_valid_part2_wh_question_with_3_choices():
    item = q("Where is the new branch office?", choices("On Main Street.", "Yes, it is.", "At three o'clock."))
    assert question_issues(item, "P2", "wh-question", GRAMMAR) == []


def test_utcid04_two_correct_choices():
    item = p5(chs=[ChoiceLLM(label=l, content=c, is_correct=l in "AB")
                   for l, c in zip("ABCD", ["will be submitted", "submitting", "submit", "to submit"])])
    assert question_issues(item, "P5", None, GRAMMAR) == ["Phải có đúng 1 đáp án đúng (có 2)."]


def test_utcid05_no_correct_choice():
    item = p5(chs=choices("will be submitted", "submitting", "submit", "to submit", correct=-1))
    assert question_issues(item, "P5", None, GRAMMAR) == ["Phải có đúng 1 đáp án đúng (có 0)."]


def test_utcid06_duplicate_choices_after_removing_label_and_case():
    item = p5(chs=choices("will be submitted", "submitting", "C.  Will be  SUBMITTED", "to submit"))
    assert question_issues(item, "P5", None, GRAMMAR) == ["Hai đáp án trùng nhau: (A) và (C)."]


def test_utcid07_empty_choice():
    item = p5(chs=choices("will be submitted", "B. ", "submit", "to submit"))
    assert question_issues(item, "P5", None, GRAMMAR) == ["Đáp án (B) để trống."]


def test_utcid08_question_number_in_content():
    item = p5(content="Question 5: The report ------- by Friday.")
    assert question_issues(item, "P5", None, GRAMMAR) == ["Nội dung chứa số câu."]


@pytest.mark.parametrize("content", ["The report is due by Friday.", "The ------- report ------- by Friday."],
                         ids=["khong-co-cho-trong", "hai-cho-trong"])
def test_utcid09_part5_needs_exactly_one_blank(content):
    assert question_issues(p5(content=content), "P5", None, GRAMMAR) == [
        "Câu Part 5 cần đúng 1 chỗ trống (-------)."]


@pytest.mark.xfail(strict=True, reason="DEF-F13-01: kiểm chủ điểm ngữ pháp bị thụt vào nhánh Part 2 (commit 2825113), "
                                       "câu ngữ pháp Part 5 không còn được kiểm")
def test_utcid10_part5_grammar_question_without_valid_topic():
    item = p5(grammar=["made-up-topic"])
    assert question_issues(item, "P5", None, GRAMMAR) == ["Câu ngữ pháp chưa gắn được chủ điểm ngữ pháp hợp lệ."]


def test_utcid11_part2_wrong_format():
    item = q("Do you know where the new branch is?", choices("On Main Street.", "Yes, I do.", "Next week."))
    assert question_issues(item, "P2", "wh-question", GRAMMAR) == [
        "Câu không thuộc dạng yêu cầu (wh-question): nhận ra là yes-no-question."]


def test_utcid12_part6_question_with_two_formats():
    item = q("{{1}}", choices("hire", "hires", "hired", "hiring"), formats=["grammar", "vocabulary"],
             grammar=["verb-tense"])
    assert question_issues(item, "P6", None, GRAMMAR) == [
        "Câu Part 6 cần đúng 1 dạng: grammar, vocabulary hoặc sentence-insertion."]


def test_utcid13_part6_grammar_question_without_valid_topic():
    item = q("{{1}}", choices("hire", "hires", "hired", "hiring"), formats=["grammar"], grammar=["made-up-topic"])
    assert question_issues(item, "P6", None, GRAMMAR) == ["Câu ngữ pháp chưa gắn được chủ điểm ngữ pháp hợp lệ."]


def test_utcid14_part6_sentence_insertion_needs_full_sentences():
    item = q("{{4}}", choices("Thank you.", "See you soon.", "We look forward to meeting you.", "Call us."),
             formats=["sentence-insertion"])
    assert question_issues(item, "P6", None, GRAMMAR) == ["Câu chèn câu cần 4 phương án là câu hoàn chỉnh."]


def test_utcid15_part1_choice_describing_colour():
    item = q("", choices("A man is reading a newspaper.", "A woman is wearing a red coat.",
                         "Some chairs are stacked.", "A door is open."))
    assert question_issues(item, "P1", None, GRAMMAR) == [
        "Phương án (B) tả màu sắc, ảnh Part 1 là ảnh đen trắng."]


# ─────────────── group_issues(): nhóm Part 6 ───────────────

def p6_group(text=None, n_insert=1, n_questions=4):
    text = text or (f"Dear staff, {words(25)} {{{{1}}}} {words(25)}. {{{{2}}}} {words(25)} {{{{3}}}} "
                    f"{words(25)} {{{{4}}}}")
    full = ["Our team has grown quickly this year.", "Please review the attached schedule today.",
            "We will announce the winners next week.", "The office will close early on Friday."]
    qs = [q(f"{{{{{k}}}}}", choices(*full) if k <= n_insert else choices("hire", "hires", "hired", "hiring"),
            formats=["sentence-insertion"] if k <= n_insert else ["grammar"], grammar=["verb-tense"])
          for k in range(1, n_questions + 1)]
    return PassageWithQuestionsLLM(passage_content=text, passage_type_code="email", questions=qs)


def test_utcid16_valid_part6_group():
    assert group_issues(p6_group(), "P6", 4) == []


def test_utcid17_part6_missing_blank_and_old_style_blank():
    text = f"Dear staff, {words(30)} {{{{1}}}} {words(30)} {{{{2}}}} {words(30)} ---- {{{{4}}}} {words(10)}"
    assert group_issues(p6_group(text), "P6", 4) == [
        "Đoạn văn cần đúng 1 chỗ trống {{3}} (có 0).",
        "Đoạn văn còn chỗ trống kiểu cũ (---- / ____), phải dùng {{1}}…{{4}}.",
    ]


@pytest.mark.parametrize("n_words,expected", [(79, ["Văn bản Part 6 dài 79 từ (chuẩn khoảng 120–170)."]), (80, [])],
                         ids=["79-tu", "80-tu"])
def test_utcid18_part6_text_length_boundary(n_words, expected):
    text = f"{words(n_words - 4)} {{{{1}}}} {{{{2}}}} {{{{3}}}} {{{{4}}}} a b c d"
    assert group_issues(p6_group(text), "P6", 4) == expected


def test_utcid19_part6_group_with_3_questions():
    assert group_issues(p6_group(n_questions=3), "P6", 4) == ["Part 6: nhóm cần đúng 4 câu (có 3)."]


def test_utcid20_part6_two_sentence_insertions():
    assert group_issues(p6_group(n_insert=2), "P6", 4) == ["Part 6: mỗi đoạn cần đúng 1 câu chèn câu (có 2)."]


# ─────────────── group_issues(): nhóm Part 3 / Part 4 (bài nghe) ───────────────

def conversation(n_lines=6, labels=("M", "W"), extra=""):
    lines = [f"{labels[i % len(labels)]}: {words(15, 'meeting')} {extra if i == 1 else ''}".rstrip()
             for i in range(n_lines)]
    return "\n".join(lines)


def listening_questions(formats=("main-idea", "detail", "inference"), contents=None):
    contents = contents or ["What are the speakers discussing?", "When is the meeting?", "What will the man do next?"]
    return [q(c, choices("A budget", "A schedule", "A client", "A product"), formats=[f])
            for c, f in zip(contents, formats)]


def p3_group(transcript=None, questions=None, graphic=None):
    return PassageWithQuestionsLLM(transcript=transcript or conversation(), passage_type_code="conversation",
                                   questions=questions or listening_questions(), graphic=graphic)


def test_utcid21_valid_part3_conversation():
    assert group_issues(p3_group(), "P3", 3) == []


def test_utcid22_part3_line_without_speaker_label_and_one_speaker():
    transcript = "M: " + words(15, "meeting") + "\n" + "\n".join(words(15, "meeting") for _ in range(5))
    assert group_issues(p3_group(transcript), "P3", 3) == [
        'Mỗi lượt hội thoại phải bắt đầu bằng nhãn "M:", "W:", "M2:" hoặc "W2:".',
        "Hội thoại cần 2–3 người nói (có 1).",
    ]


def test_utcid23_part3_conversation_with_5_turns_is_too_short():
    transcript = conversation(5).replace(words(15, "meeting"), words(17, "meeting"))
    assert group_issues(p3_group(transcript), "P3", 3) == ["Hội thoại quá ngắn (5 lượt)."]


def test_utcid24_part3_requested_3_speakers_but_has_2():
    assert group_issues(p3_group(), "P3", 3, want_speakers=3) == ["Yêu cầu hội thoại 3 người nói (có 2)."]


def test_utcid25_part4_talk_with_speaker_label_and_unknown_type():
    item = PassageWithQuestionsLLM(transcript=conversation(6, labels=("W",)), passage_type_code="podcast",
                                   questions=listening_questions())
    assert group_issues(item, "P4", 3, type_codes=P4_TYPES) == [
        "Bài nói Part 4 chỉ có một người nói, không ghi nhãn người nói.",
        "Loại bài nói không có trong danh mục: podcast.",
    ]


def test_utcid26_implied_meaning_quote_not_in_transcript():
    qs = listening_questions(("main-idea", "detail", "implied-meaning"), [
        "What are the speakers discussing?", "When is the meeting?",
        'What does the woman mean when she says, "I can handle the report"?'])
    assert group_issues(p3_group(questions=qs), "P3", 3) == [
        "Câu hàm ý trích câu không có nguyên văn trong bài nghe (trích: “I can handle the report”)."]


def test_utcid27_implied_meaning_quote_found_despite_punctuation():
    """Câu trích kết thúc bằng dấu chấm, trong bài nói tiếp bằng dấu phẩy và dấu nháy cong -> vẫn tính là có."""
    qs = listening_questions(("main-idea", "detail", "implied-meaning"), [
        "What are the speakers discussing?", "When is the meeting?",
        'What does the woman mean when she says, "I\'ll take care of it."?'])
    transcript = conversation(extra="I’ll take care of it, don't worry.")
    assert group_issues(p3_group(transcript, qs), "P3", 3) == []


def test_utcid28_graphic_question_when_no_graphic_requested():
    qs = listening_questions(("main-idea", "detail", "graphic"), [
        "What are the speakers discussing?", "When is the meeting?", "Look at the graphic. Which room?"])
    assert group_issues(p3_group(questions=qs), "P3", 3) == ["Nhóm không yêu cầu hình nhưng có hình / câu graphic."]


ROOMS = GraphicLLM(kind="table", title="Meeting Rooms", columns=["Day", "Room"],
                   rows=[["Monday", "Room 101"], ["Tuesday", "Room 202"], ["Wednesday", "Room 303"]])
FLOORS = GraphicLLM(kind="table", title="Directory", columns=["Department", "Floor"],
                    rows=[["Sales", "Floor 2"], ["Legal", "Floor 3"], ["IT", "Floor 4"]])


def graphic_group(graphic, options, correct, extra):
    qs = listening_questions()[:2] + [
        q("Look at the graphic. Where will the speakers go?", choices(*options, correct=correct), formats=["graphic"])]
    return p3_group(conversation(extra=extra), qs, graphic)


def test_utcid29_valid_graphic_question():
    item = graphic_group(ROOMS, ["Room 101", "Room 202", "Room 303", "Monday"], 1, "We meet on Tuesday.")
    assert group_issues(item, "P3", 3, with_graphic=True) == []


def test_utcid30_graphic_choice_not_in_figure():
    item = graphic_group(ROOMS, ["Room 101", "Room 202", "Room 404", "Monday"], 1, "We meet on Tuesday.")
    assert group_issues(item, "P3", 3, with_graphic=True) == [
        'Phương án (C) "Room 404" của câu graphic không có trong hình.']


def test_utcid31_transcript_says_graphic_answer_directly():
    item = graphic_group(ROOMS, ["Room 101", "Room 202", "Room 303", "Monday"], 1, "We meet in Room 202.")
    assert group_issues(item, "P3", 3, with_graphic=True) == [
        'Bài nghe nói thẳng đáp án câu graphic ("Room 202"): không cần nhìn hình.']


def test_utcid32_transcript_says_graphic_answer_as_ordinal():
    """Đáp án "Floor 3", bài nghe nói "the third floor" -> vẫn là nói thẳng đáp án."""
    item = graphic_group(FLOORS, ["Floor 2", "Floor 3", "Floor 4", "Sales"], 1, "Take the lift to the third floor.")
    assert group_issues(item, "P3", 3, with_graphic=True) == [
        'Bài nghe nói thẳng đáp án câu graphic ("Floor 3"): không cần nhìn hình.']
