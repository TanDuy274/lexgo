import { Question } from '../questions/entities/question.entity';

/**
 * Quy tắc đề thi (docs/pham_vi_admin.md §3.2): suy ra skill và thời lượng mặc định.
 * Khung đề và bộ kiểm tra publish nằm ở test-blueprint.ts. Hàm thuần, không đụng DB.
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
