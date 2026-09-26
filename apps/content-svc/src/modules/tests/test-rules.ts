import { Question } from '../questions/entities/question.entity';

/**
 * Quy tắc đề thi (docs/pham_vi_admin.md §3.2): suy ra skill, thời lượng mặc định,
 * và danh sách lỗi chặn publish. Hàm thuần, không đụng DB.
 */

/** Thời lượng chuẩn đề Full test (45 nghe + 75 đọc). */
export const FULL_TEST_MINUTES = 120;

/** Số giây ước tính mỗi câu, dùng tính thời lượng mặc định cho mini_test / part_practice. */
const SECONDS_PER_QUESTION = { listening: 30, reading: 45 } as const;

type WithPart = Pick<Question, 'part'> &
  Partial<Pick<Question, 'passage' | 'audioUrl' | 'reviewStatus'>>;

/** listening | reading | mixed, theo skill của Part các câu trong đề. Đề rỗng → null. */
export function inferSkill(questions: WithPart[]): string | null {
  const skills = new Set(questions.map((q) => q.part?.skill).filter(Boolean));
  if (skills.size === 0) return null;
  if (skills.size > 1) return 'mixed';
  return [...skills][0];
}

/** Thời lượng mặc định (phút) theo loại đề và số câu từng kỹ năng. */
export function defaultDuration(type: string, questions: WithPart[]): number {
  if (type === 'full_test') return FULL_TEST_MINUTES;
  const seconds = questions.reduce(
    (sum, q) =>
      sum +
      (q.part?.skill === 'listening'
        ? SECONDS_PER_QUESTION.listening
        : SECONDS_PER_QUESTION.reading),
    0,
  );
  return Math.max(1, Math.ceil(seconds / 60));
}

/**
 * Lỗi chặn publish. Rỗng = publish được.
 * `questions` phải theo đúng thứ tự order_no và đã load `part`, `passage`.
 */
export function publishIssues(
  test: { type: string; durationMinutes?: number | null },
  questions: WithPart[],
): string[] {
  const issues: string[] = [];
  if (questions.length === 0) return ['Đề chưa có câu hỏi.'];

  const countByPart = new Map<
    string,
    { n: number; standard: number | null | undefined }
  >();
  for (const q of questions) {
    const code = q.part.code;
    const cur = countByPart.get(code) ?? {
      n: 0,
      standard: q.part.standardQuestionCount,
    };
    cur.n += 1;
    countByPart.set(code, cur);
  }

  if (test.type === 'full_test') {
    for (const code of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7']) {
      const c = countByPart.get(code);
      const standard =
        c?.standard ??
        questions.find((q) => q.part.code === code)?.part.standardQuestionCount;
      if (!c) issues.push(`Thiếu ${partLabel(code)}.`);
      else if (standard && c.n !== standard)
        issues.push(`${partLabel(code)} có ${c.n} câu, chuẩn là ${standard}.`);
    }
  }
  if (test.type === 'part_practice' && countByPart.size > 1) {
    issues.push(
      `Đề luyện theo Part chỉ được có 1 Part (đang có ${[...countByPart.keys()].map(partLabel).join(', ')}).`,
    );
  }

  // Part phải theo thứ tự tăng dần (1 → 7), giống đề thật
  for (let i = 1; i < questions.length; i++) {
    if (questions[i].part.code < questions[i - 1].part.code) {
      issues.push('Câu hỏi chưa xếp theo thứ tự Part 1 → 7.');
      break;
    }
  }

  const notApproved = questions.filter(
    (q) => q.reviewStatus && q.reviewStatus !== 'approved',
  ).length;
  if (notApproved) issues.push(`${notApproved} câu chưa được duyệt.`);

  const missingAudio = questions.filter(
    (q) => q.part.skill === 'listening' && !q.audioUrl && !q.passage?.audioUrl,
  ).length;
  if (missingAudio) issues.push(`${missingAudio} câu nghe chưa có audio.`);

  if (!test.durationMinutes || test.durationMinutes <= 0)
    issues.push('Chưa đặt thời lượng.');
  return issues;
}

function partLabel(code: string) {
  return code.replace('P', 'Part ');
}
