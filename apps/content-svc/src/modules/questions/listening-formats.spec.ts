import {
  P2_FORMATS,
  part2Format,
  part2FormatCodes,
} from './listening-formats';

// Bảng ví dụ dùng CHUNG với ai-svc (tests/test_part2_formats.py): hai bản luật phải cho cùng kết quả.
// Sửa luật ở một bên thì sửa bảng ở cả hai bên.
const CASES: [string, string][] = [
  ['Where is the meeting being held?', 'wh-question'],
  ['Mr. Thomas, where is the printer?', 'wh-question'],
  ['Do you have the quarterly report?', 'yes-no-question'],
  ["You're coming to the seminar, aren't you?", 'tag-negative-question'],
  ["Haven't you finished the invoice yet?", 'tag-negative-question'],
  ['Would you like tea or coffee?', 'choice-question'],
  ['Is the store open or closed?', 'choice-question'],
  ['Could you send me the file?', 'request-suggestion'],
  ["Why don't we take a break?", 'request-suggestion'],
  ["Let's start the meeting.", 'request-suggestion'],
  ['The projector is broken.', 'statement'],
];

describe('part2Format', () => {
  it.each(CASES)('%s → %s', (content, expected) => {
    expect(part2Format(content)).toBe(expected);
  });

  it('chỉ trả về dạng thuộc Part 2', () => {
    for (const [content] of CASES) {
      expect(P2_FORMATS).toContain(part2Format(content));
    }
  });
});

describe('part2FormatCodes', () => {
  it('giữ dạng Part 2 AI đã gắn, bỏ dạng không thuộc Part 2', () => {
    expect(
      part2FormatCodes('Where is it?', ['detail', 'yes-no-question']),
    ).toEqual(['yes-no-question']);
  });

  it('chưa có dạng Part 2 thì gắn theo câu chữ', () => {
    expect(part2FormatCodes('Where is it?', ['detail'])).toEqual([
      'wh-question',
    ]);
  });
});
