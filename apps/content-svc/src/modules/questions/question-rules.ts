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

/** "Questions 32-34 refer to…", "Number 7." — số câu do hệ thống ghép theo vị trí trong đề */
const NUMBERING_RE = /\b(questions?\s+\d+|number\s+\d+)\b/i;

/**
 * Tầng 3 bộ kiểm tra chuẩn đề (docs/chuan_de_toeic_lr.md §5): nội dung không chứa số câu, các đáp án
 * không trùng nhau. Dùng khi lưu câu AI sinh.
 */
export function contentIssues(
  content: string | null | undefined,
  choices: { label?: string; content?: string | null }[],
): string[] {
  const issues: string[] = [];
  if (NUMBERING_RE.test(content ?? ''))
    issues.push(
      'Nội dung không được chứa số câu ("Questions 32…", "Number 7").',
    );
  const seen = new Map<string, string>();
  for (const c of choices) {
    const key = (c.content ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!key) {
      issues.push(`Đáp án (${c.label ?? '?'}) để trống.`);
      continue;
    }
    if (seen.has(key)) {
      issues.push(
        `Hai đáp án trùng nhau: (${seen.get(key)}) và (${c.label ?? '?'}).`,
      );
      continue;
    }
    seen.set(key, c.label ?? '?');
  }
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

// ──────────────────────────────────────────────
// Nhóm câu (Part 3, 4, 6, 7) — docs/chuan_de_toeic_lr.md §2, quy ước nội dung ở §3 bản đề xuất
// ──────────────────────────────────────────────

export interface RuleGroup {
  documents?: { type: string; content: string }[] | null;
  content?: string | null;
  transcript?: string | null;
  audioUrl?: string | null;
  imageUrl?: string | null;
  speakerCount?: number | null;
}

export interface RuleGroupQuestion extends RuleChoiceHolder {
  content?: string | null;
  /** Mã dạng câu (graphic, sentence-insertion…) */
  formats: string[];
}
interface RuleChoiceHolder {
  choices: RuleChoice[];
}

const GROUP_SIZE: Record<string, [number, number]> = {
  P3: [3, 3],
  P4: [3, 3],
  P6: [4, 4],
  P7: [2, 5],
};

/** Người nói trong transcript: các nhãn đầu dòng "W:", "M:", "W2:"… */
export function transcriptSpeakers(transcript?: string | null): string[] {
  const found = new Set<string>();
  for (const line of (transcript ?? '').split('\n')) {
    const m = line.match(/^\s*([A-Z][A-Za-z]?\d?)\s*:/);
    if (m) found.add(m[1]);
  }
  return [...found];
}

/**
 * Cấu trúc bắt buộc của một nhóm câu trước khi gửi duyệt.
 * `legacy` = dữ liệu mẫu cũ: bỏ qua các quy ước ký hiệu mới ({{1}}, [1]…) mà dữ liệu mẫu không có.
 */
export function groupStructureIssues(
  partCode: string,
  group: RuleGroup,
  questions: RuleGroupQuestion[],
  legacy = false,
): string[] {
  const issues: string[] = [];
  const label = `Part ${partCode.slice(1)}`;
  const [min, max] = GROUP_SIZE[partCode] ?? [1, 5];
  if (questions.length < min || questions.length > max)
    issues.push(
      min === max
        ? `${label}: mỗi nhóm cần đúng ${min} câu (đang có ${questions.length}).`
        : `${label}: mỗi nhóm cần ${min}–${max} câu (đang có ${questions.length}).`,
    );
  questions.forEach((q, i) => {
    for (const msg of choiceIssues(partCode, q.choices))
      issues.push(`Câu ${i + 1}: ${msg}`);
    // Part 6 chỉ có đáp án điền vào chỗ trống; các Part khác phải có câu hỏi in
    if (partCode !== 'P6' && !(q.content ?? '').trim())
      issues.push(`Câu ${i + 1}: chưa có nội dung câu hỏi.`);
  });

  const listening = partCode === 'P3' || partCode === 'P4';
  if (listening) {
    if (!group.audioUrl) issues.push('Bài nghe chưa có audio.');
    if (!legacy && !(group.transcript ?? group.content ?? '').trim())
      issues.push('Chưa có transcript bài nghe.');
  }
  if (partCode === 'P3' && !legacy) {
    if (group.speakerCount !== 2 && group.speakerCount !== 3)
      issues.push('Hội thoại cần khai báo số người nói (2 hoặc 3).');
    const speakers = transcriptSpeakers(group.transcript);
    if (
      speakers.length &&
      group.speakerCount &&
      speakers.length !== group.speakerCount
    )
      issues.push(
        `Transcript có ${speakers.length} người nói (${speakers.join(', ')}) nhưng khai báo ${group.speakerCount}.`,
      );
  }
  if (questions.some((q) => q.formats.includes('graphic')) && !group.imageUrl)
    issues.push(
      'Có câu graphic nhưng nhóm chưa có ảnh graphic (bảng / bản đồ / lịch…).',
    );

  const docs = group.documents?.length
    ? group.documents
    : [{ type: '', content: group.content ?? '' }];
  const text = docs.map((d) => d.content ?? '').join('\n');
  if (!listening && !text.trim()) issues.push('Chưa có nội dung đoạn văn.');

  if (partCode === 'P6') {
    const ins = questions.filter((q) =>
      q.formats.includes('sentence-insertion'),
    ).length;
    if (ins !== 1)
      issues.push(`Part 6: mỗi đoạn cần đúng 1 câu chèn câu (đang có ${ins}).`);
    if (!legacy)
      for (let i = 1; i <= questions.length; i++)
        if (!text.includes(`{{${i}}}`))
          issues.push(`Đoạn văn thiếu chỗ trống {{${i}}} cho câu ${i}.`);
  }
  if (partCode === 'P7' && !legacy) {
    const n = docs.filter((d) => (d.content ?? '').trim()).length;
    if (questions.length === 5 && n < 2)
      issues.push('Bộ 5 câu (Part 7 nhiều văn bản) cần 2 hoặc 3 văn bản.');
    if (questions.length < 5 && n > 1)
      issues.push('Bài đơn Part 7 (2–4 câu) chỉ có 1 văn bản.');
    if (
      questions.some((q) => q.formats.includes('sentence-insertion')) &&
      !['[1]', '[2]', '[3]', '[4]'].every((m) => text.includes(m))
    )
      issues.push(
        'Có câu chèn câu nhưng văn bản chưa đánh dấu đủ vị trí [1] [2] [3] [4].',
      );
  }
  return issues;
}
