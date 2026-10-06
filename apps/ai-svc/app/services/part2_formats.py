"""
Dạng câu Part 2 theo câu chữ của câu hỏi (question_formats, docs/chuan_de_toeic_lr.md §3).

PHẢI khớp bản của content-svc: apps/content-svc/src/modules/questions/listening-formats.ts (part2Format), nơi
tự gắn dạng khi lưu câu. Sửa luật ở đây thì sửa cả bên đó. ai-svc dùng để kiểm câu sinh theo dạng yêu cầu có
thật sự thuộc dạng đó không.
"""
import re

P2_FORMATS = (
    "wh-question",
    "yes-no-question",
    "tag-negative-question",
    "choice-question",
    "request-suggestion",
    "statement",
)

_AUX = "am|is|are|was|were|do|does|did|have|has|had|will|would|can|could|shall|should|may|might|must"
_NEG_AUX = ("(?:isn't|aren't|wasn't|weren't|don't|doesn't|didn't|haven't|hasn't|hadn't|won't|wouldn't|can't|"
            "couldn't|shan't|shouldn't|mustn't)")

# "Mr. Thomas, …", "Excuse me, …": bỏ lời gọi / mở đầu trước khi xét câu hỏi
_VOCATIVE_RE = re.compile(r"^(?:(?:Mr|Mrs|Ms|Dr|Professor)\.?\s+[A-Z][\w'-]*|Excuse me|Sorry|Hi|Hello|[A-Z][a-z]+),\s+")
_TAG_RE = re.compile(
    rf",\s*(?:right|correct|(?:{_AUX}|{_NEG_AUX})(?:\s+not)?\s+(?:i|you|we|they|he|she|it|there))\s*\?$", re.I)
_NEGATIVE_RE = re.compile(rf"^{_NEG_AUX}\b", re.I)
_REQUEST_RE = re.compile(
    r"^(?:let's|let us|please|why don't|why not|how about|what about|would you mind|do you mind|"
    r"(?:could|can|would) you\b(?! rather\b)|(?:could|can|may|shall|should) (?:i|we)\b|would you like|"
    r"do you want (?:me|us) to|would it be possible)", re.I)
_WH_RE = re.compile(
    r"^(?:(?:under|in|at|for|from|to|with|by|on|about|since|until) )?(?:who|whom|whose|what|which|when|where|why|how)\b",
    re.I)


def part2_format(content: str) -> str:
    """Thứ tự: đuôi → lựa chọn → đề nghị → Wh- → phủ định → Yes/No (không phải câu hỏi: trần thuật / đề nghị)."""
    c = _VOCATIVE_RE.sub("", (content or "").strip(), count=1)
    if not re.search(r"\?\s*$", c):
        return "request-suggestion" if re.match(r"^(?:let's|let us|please)\b", c, re.I) else "statement"
    if _TAG_RE.search(c):
        return "tag-negative-question"
    if re.search(r"\bor\b(?! not\b)", c, re.I):
        return "choice-question"
    if _REQUEST_RE.match(c):
        return "request-suggestion"
    if _WH_RE.match(c):
        return "wh-question"
    if _NEGATIVE_RE.match(c):
        return "tag-negative-question"
    return "yes-no-question"


# Hướng dẫn viết riêng cho từng dạng khi yêu cầu sinh đúng 1 dạng (generate form / Kho luyện tập)
P2_FORMAT_RULES = {
    "wh-question": "câu hỏi bắt đầu bằng Who / What / Which / When / Where / Why / How; 3 phản hồi, chỉ 1 phản hồi trả "
                   "lời đúng loại thông tin được hỏi (hỏi When đáp thời gian, hỏi Where đáp nơi chốn…).",
    "yes-no-question": "câu hỏi Yes/No bắt đầu bằng trợ động từ (Do / Is / Are / Have / Did / Will…), KHÔNG chứa 'or' "
                       "và không phải lời đề nghị. Phản hồi đúng có thể là Yes/No hoặc gián tiếp ('Let me check.').",
    "tag-negative-question": "CÂU HỎI ĐUÔI (kết thúc bằng ', isn't it?' / ', don't they?' / ', right?') hoặc câu hỏi "
                             "phủ định (Isn't…, Don't…, Shouldn't…, Haven't…). Câu hỏi kết thúc bằng dấu '?'.",
    "choice-question": "câu hỏi lựa chọn có 'or' nối hai lựa chọn ('Would you prefer A or B?', 'Do you … or …?'). "
                       "Phản hồi đúng chọn một trong hai hoặc đáp gián tiếp hợp lý.",
    "request-suggestion": "lời đề nghị / yêu cầu / gợi ý: 'Could you…?', 'Would you like…?', 'Can I…?', 'Should we…?', "
                          "'Why don't we…?', 'Let's…'. KHÔNG chứa 'or'. Phản hồi đúng đồng ý / từ chối / đề xuất khác.",
    "statement": "CÂU TRẦN THUẬT (không có dấu '?', không bắt đầu bằng Let's / Please): một nhận xét hoặc thông báo "
                 "('The projector is broken.'); 3 phản hồi, chỉ 1 phản hồi tiếp lời hợp lý.",
}
