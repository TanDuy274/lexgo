/**
 * Dạng câu Part 1 / Part 2 (question_formats, docs/chuan_de_toeic_lr.md §3).
 * Part 1 xếp theo nội dung tranh (AI gắn nhãn: cần nhìn tranh / đọc giải thích).
 * Part 2 nhận ra chắc chắn từ câu chữ của câu hỏi → gắn tự động khi lưu câu (part2Format).
 */
export const P1_FORMATS = ['photo-one-person', 'photo-people', 'photo-scene'];
export const P2_FORMATS = [
  'wh-question',
  'yes-no-question',
  'tag-negative-question',
  'choice-question',
  'request-suggestion',
  'statement',
];
// Dạng câu dùng chung cho Part 3 và 4 (thứ tự hiện ở trang Luyện tập); 'purpose' chỉ hiện khi kho đã có câu gắn dạng này
export const P34_FORMATS = [
  'graphic',
  'implied-meaning',
  'main-idea',
  'purpose',
  'detail',
  'inference',
];
// Hội thoại Part 3 "with three speakers": từ số người nói này trở lên tính là hội thoại nhiều người
export const MULTI_SPEAKER_MIN = 3;

const AUX =
  'am|is|are|was|were|do|does|did|have|has|had|will|would|can|could|shall|should|may|might|must';
const NEG_AUX =
  "(?:isn't|aren't|wasn't|weren't|don't|doesn't|didn't|haven't|hasn't|hadn't|won't|wouldn't|can't|couldn't|shan't|shouldn't|mustn't)";

// "Mr. Thomas, …", "Excuse me, …": bỏ lời gọi / mở đầu trước khi xét câu hỏi
const VOCATIVE_RE =
  /^(?:(?:Mr|Mrs|Ms|Dr|Professor)\.?\s+[A-Z][\w'-]*|Excuse me|Sorry|Hi|Hello|[A-Z][a-z]+),\s+/;
const TAG_RE = new RegExp(
  `,\\s*(?:right|correct|(?:${AUX}|${NEG_AUX})(?:\\s+not)?\\s+(?:i|you|we|they|he|she|it|there))\\s*\\?$`,
  'i',
);
const NEGATIVE_RE = new RegExp(`^${NEG_AUX}\\b`, 'i');
const REQUEST_RE =
  /^(?:let's|let us|please|why don't|why not|how about|what about|would you mind|do you mind|(?:could|can|would) you\b(?! rather\b)|(?:could|can|may|shall|should) (?:i|we)\b|would you like|do you want (?:me|us) to|would it be possible)/i;
const WH_RE =
  /^(?:(?:under|in|at|for|from|to|with|by|on|about|since|until) )?(?:who|whom|whose|what|which|when|where|why|how)\b/i;

/** Dạng câu Part 2 từ câu hỏi / câu nói (thứ tự: đuôi → lựa chọn → đề nghị → Wh- → phủ định → Yes/No) */
export function part2Format(content: string): string {
  const c = content.trim().replace(VOCATIVE_RE, '');
  if (!/\?\s*$/.test(c))
    return /^(?:let's|let us|please)\b/i.test(c)
      ? 'request-suggestion'
      : 'statement';
  if (TAG_RE.test(c)) return 'tag-negative-question';
  if (/\bor\b(?! not\b)/i.test(c)) return 'choice-question';
  if (REQUEST_RE.test(c)) return 'request-suggestion';
  if (WH_RE.test(c)) return 'wh-question';
  if (NEGATIVE_RE.test(c)) return 'tag-negative-question';
  return 'yes-no-question';
}

/** Nhãn dạng câu của 1 câu Part 2: bỏ dạng không thuộc Part 2 (vd. "detail" AI gắn nhầm), chưa có thì gắn theo câu chữ */
export function part2FormatCodes(content: string, codes: string[]): string[] {
  const own = codes.filter((c) => P2_FORMATS.includes(c));
  return own.length ? own : [part2Format(content)];
}
