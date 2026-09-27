/**
 * Quy tắc câu hỏi theo Part (docs/pham_vi_admin.md §3.1). Hàm thuần, không đụng DB.
 * - `structureIssues`: cấu trúc bắt buộc của từng Part (số đáp án, ảnh, audio, nhóm câu).
 * - `approvalIssues`: cấu trúc + nhãn + giải thích; rỗng thì mới được duyệt.
 */

interface RuleQuestion {
  content?: string | null;
  audioUrl?: string | null;
  imageUrl?: string | null;
  difficulty?: string | null;
  explanation?: string | null;
  part?: { code: string } | null;
  passage?: { audioUrl?: string | null; imageUrl?: string | null } | null;
  grammarTopics?: unknown[];
  vocabTopics?: unknown[];
}

interface RuleChoice {
  isCorrect?: boolean;
}

const CHOICES_PER_PART: Record<string, number> = {
  P1: 4,
  P2: 3,
  P3: 4,
  P4: 4,
  P5: 4,
  P6: 4,
  P7: 4,
};
const GROUP_PARTS = ['P3', 'P4', 'P6', 'P7'];

/** Số đáp án đúng chuẩn Part và đúng 1 đáp án đúng. Kiểm ngay khi lưu. */
export function choiceIssues(
  partCode: string | undefined,
  choices: RuleChoice[],
): string[] {
  const issues: string[] = [];
  const need = partCode ? CHOICES_PER_PART[partCode] : undefined;
  if (need && choices.length !== need)
    issues.push(
      `Part ${partCode!.slice(1)} cần ${need} đáp án (đang có ${choices.length}).`,
    );
  if (choices.filter((c) => c.isCorrect).length !== 1)
    issues.push('Phải có đúng 1 đáp án đúng.');
  return issues;
}

/** Cấu trúc đầy đủ theo Part (ảnh, audio, nhóm câu…). Kiểm khi duyệt. */
export function structureIssues(
  q: RuleQuestion,
  choices: RuleChoice[],
): string[] {
  const code = q.part?.code;
  if (!code) return ['Chưa chọn Part.'];
  const issues = choiceIssues(code, choices);

  if (code === 'P1' && !q.imageUrl) issues.push('Part 1 cần ảnh.');
  if ((code === 'P1' || code === 'P2') && !q.audioUrl)
    issues.push(`Part ${code.slice(1)} cần audio.`);
  if (GROUP_PARTS.includes(code) && !q.passage)
    issues.push(
      `Part ${code.slice(1)} phải thuộc một nhóm câu (đoạn văn/bài nghe).`,
    );
  if ((code === 'P3' || code === 'P4') && q.passage && !q.passage.audioUrl)
    issues.push('Bài nghe của nhóm chưa có audio.');
  if (code === 'P5' && !(q.content ?? '').includes('---'))
    issues.push('Câu Part 5 cần chỗ trống (-------).');
  return issues;
}

export function approvalIssues(
  q: RuleQuestion,
  choices: RuleChoice[],
): string[] {
  const issues = structureIssues(q, choices);
  if (!q.difficulty) issues.push('Chưa có độ khó.');
  const code = q.part?.code;
  if (
    (code === 'P5' || code === 'P6') &&
    !q.grammarTopics?.length &&
    !q.vocabTopics?.length
  ) {
    issues.push('Part 5/6 cần ít nhất 1 chủ đề ngữ pháp hoặc từ vựng.');
  }
  // Chỉ tính giải thích đã qua người duyệt; ai_explanation là cache sinh cho học viên, chưa ai kiểm
  if (!q.explanation?.trim()) issues.push('Chưa có giải thích.');
  return issues;
}
