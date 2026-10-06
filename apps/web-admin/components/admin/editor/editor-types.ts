// Trạng thái của trình soạn câu hỏi / nhóm câu và chuyển đổi từ / sang API.
import type { BankGroup, ContentSource, PartCode } from "@/lib/content";
import type { ImageCredit } from "@/lib/generate";

export type DraftChoice = {
  label: string;
  content: string;
  isCorrect: boolean;
};

export type DraftQuestion = {
  id?: string;
  content: string;
  translation: string;
  audioUrl: string;
  /** Ảnh câu hỏi (Part 1) */
  imageUrl: string;
  /** Ghi công khi ảnh chọn từ Unsplash; null = ảnh tự tải lên */
  imageCredit?: ImageCredit | null;
  explanation: string;
  difficulty: string;
  grammarTopicIds: number[];
  vocabTopicIds: number[];
  questionFormatIds: number[];
  choices: DraftChoice[];
  /** Chỉ đọc: trạng thái, lý do trả lại, mã */
  reviewStatus?: string;
  reviewNote?: string | null;
  code?: string | null;
  /** Kho và việc chốt độ khó: câu AI thuộc kho đề phải xác nhận độ khó trước khi duyệt */
  pool?: "exam" | "practice";
  difficultyConfirmedAt?: string | null;
  /** Ô AI vừa điền, chưa được người soạn sửa (chỉ ở trình soạn): hiện dấu "AI" để soát kỹ */
  aiFilled?: ("choices" | "audioUrl" | "explanation" | "labels")[];
  /** Nhãn AI gợi ý lần gần nhất (chỉ ở trình soạn) → so với nhãn lúc lưu để ghi giữ / sửa */
  aiLabels?: {
    difficulty: string | null;
    grammarTopicIds: number[];
    vocabTopicIds: number[];
    questionFormatIds: number[];
  };
};

export type DraftDocument = {
  type: string;
  content: string;
  translation: string;
};

export type Draft = {
  part: PartCode;
  /** Nhóm câu: id passage; câu lẻ: không có */
  groupId?: string;
  typeId: number | null;
  documents: DraftDocument[];
  transcript: string;
  translation: string;
  audioUrl: string;
  imageUrl: string;
  speakerCount: 2 | 3 | null;
  questions: DraftQuestion[];
  code?: string | null;
  source?: ContentSource;
};

export const CHOICE_COUNT: Record<PartCode, number> = {
  P1: 4,
  P2: 3,
  P3: 4,
  P4: 4,
  P5: 4,
  P6: 4,
  P7: 4,
};
/** Số câu mặc định khi tạo nhóm mới */
export const DEFAULT_GROUP_SIZE: Partial<Record<PartCode, number>> = {
  P3: 3,
  P4: 3,
  P6: 4,
  P7: 2,
};
export const GROUP_SIZE_RANGE: Partial<Record<PartCode, [number, number]>> = {
  P3: [3, 3],
  P4: [3, 3],
  P6: [4, 4],
  P7: [2, 5],
};

/** Dạng câu nên hiện theo Part (docs/chuan_de_toeic_lr.md §3) */
export const FORMATS_BY_PART: Record<PartCode, string[]> = {
  P1: ["photo-one-person", "photo-people", "photo-scene"],
  P2: [
    "wh-question",
    "yes-no-question",
    "tag-negative-question",
    "choice-question",
    "request-suggestion",
    "statement",
  ],
  P3: [
    "graphic",
    "implied-meaning",
    "not-true",
    "main-idea",
    "detail",
    "inference",
  ],
  P4: [
    "graphic",
    "implied-meaning",
    "not-true",
    "main-idea",
    "detail",
    "inference",
  ],
  P5: ["grammar", "vocabulary"],
  P6: ["sentence-insertion", "grammar", "vocabulary"],
  P7: [
    "main-idea",
    "detail",
    "inference",
    "not-true",
    "implied-meaning",
    "sentence-insertion",
    "cross-reference",
    "vocabulary-in-context",
  ],
};

export const emptyChoices = (part: PartCode): DraftChoice[] =>
  "ABCD"
    .slice(0, CHOICE_COUNT[part])
    .split("")
    .map((label) => ({ label, content: "", isCorrect: false }));

export const emptyQuestion = (part: PartCode): DraftQuestion => ({
  content: "",
  translation: "",
  audioUrl: "",
  imageUrl: "",
  explanation: "",
  difficulty: "",
  grammarTopicIds: [],
  vocabTopicIds: [],
  questionFormatIds: [],
  choices: emptyChoices(part),
});

export const emptyDraft = (part: PartCode, isGroup: boolean): Draft => ({
  part,
  typeId: null,
  documents: [{ type: "", content: "", translation: "" }],
  transcript: "",
  translation: "",
  audioUrl: "",
  imageUrl: "",
  speakerCount: part === "P3" ? 2 : null,
  questions: Array.from(
    { length: isGroup ? (DEFAULT_GROUP_SIZE[part] ?? 1) : 1 },
    () => emptyQuestion(part),
  ),
});

type ApiQuestion = {
  id: string;
  content?: string | null;
  translation?: string | null;
  audioUrl?: string | null;
  imageUrl?: string | null;
  imageCredit?: ImageCredit | null;
  explanation?: string | null;
  difficulty?: string | null;
  grammarTopics?: { id: number }[];
  vocabTopics?: { id: number }[];
  questionFormats?: { id: number }[];
  choices?: { label: string; content: string; isCorrect?: boolean }[];
  reviewStatus?: string;
  reviewNote?: string | null;
  code?: string | null;
  source?: ContentSource;
  pool?: "exam" | "practice";
  difficultyConfirmedAt?: string | null;
  part: { code: string };
};

export function questionFromApi(q: ApiQuestion): DraftQuestion {
  return {
    id: q.id,
    content: q.content ?? "",
    translation: q.translation ?? "",
    audioUrl: q.audioUrl ?? "",
    imageUrl: q.imageUrl ?? "",
    imageCredit: q.imageCredit ?? null,
    explanation: q.explanation ?? "",
    difficulty: q.difficulty ?? "",
    grammarTopicIds: (q.grammarTopics ?? []).map((t) => t.id),
    vocabTopicIds: (q.vocabTopics ?? []).map((t) => t.id),
    questionFormatIds: (q.questionFormats ?? []).map((t) => t.id),
    choices: [...(q.choices ?? [])]
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((c) => ({
        label: c.label,
        content: c.content,
        isCorrect: !!c.isCorrect,
      })),
    reviewStatus: q.reviewStatus,
    reviewNote: q.reviewNote,
    code: q.code,
    pool: q.pool,
    difficultyConfirmedAt: q.difficultyConfirmedAt,
  };
}

export function draftFromSingle(q: ApiQuestion): Draft {
  return {
    ...emptyDraft(q.part.code as PartCode, false),
    questions: [questionFromApi(q)],
    code: q.code,
    source: q.source,
  };
}

export function draftFromGroup(
  g: BankGroup & { passage: BankGroup["passage"] & { typeId?: number } },
): Draft {
  const part = g.questions[0]?.part.code as PartCode;
  const p = g.passage as BankGroup["passage"] & {
    type?: { id?: number } | null;
    transcript?: string | null;
  };
  return {
    part,
    groupId: p.id,
    typeId: p.type?.id ?? null,
    // Dữ liệu cũ chỉ có một bản dịch chung → gán cho văn bản đầu
    documents: p.documents?.length
      ? p.documents.map((d, i) => ({
          type: d.type,
          content: d.content,
          translation:
            (d as { translation?: string }).translation ??
            (i === 0 && p.documents!.length === 1 ? (p.translation ?? "") : ""),
        }))
      : [
          {
            type: "",
            content: p.content ?? "",
            translation: p.translation ?? "",
          },
        ],
    transcript:
      p.transcript ?? (part === "P3" || part === "P4" ? (p.content ?? "") : ""),
    translation: p.translation ?? "",
    audioUrl: p.audioUrl ?? "",
    imageUrl: p.imageUrl ?? "",
    speakerCount:
      (p.speakerCount as 2 | 3 | null) ?? (part === "P3" ? null : null),
    questions: g.questions.map((q) =>
      questionFromApi(q as unknown as ApiQuestion),
    ),
    code: p.code,
    source: p.source,
  };
}

/** Body cho POST/PUT /questions/groups và POST /questions/check */
export function groupPayload(d: Draft, partId: number, submit = false) {
  const listening = d.part === "P3" || d.part === "P4";
  return {
    partId,
    typeId: d.typeId ?? undefined,
    documents: listening
      ? undefined
      : d.documents
          .filter((x) => x.content.trim())
          .map((x) => ({
            type: x.type,
            content: x.content,
            translation: x.translation || undefined,
          })),
    transcript: d.transcript || undefined,
    // Bài nghe dùng bản dịch chung; đoạn văn dịch theo từng văn bản
    translation: listening ? d.translation || undefined : undefined,
    audioUrl: d.audioUrl,
    imageUrl: d.imageUrl,
    speakerCount: d.part === "P3" ? (d.speakerCount ?? undefined) : undefined,
    questions: d.questions.map((q) => ({
      id: q.id,
      content: q.content,
      translation: q.translation || undefined,
      audioUrl: q.audioUrl || undefined,
      explanation: q.explanation || undefined,
      difficulty: q.difficulty || undefined,
      grammarTopicIds: q.grammarTopicIds,
      vocabTopicIds: q.vocabTopicIds,
      questionFormatIds: q.questionFormatIds,
      choices: q.choices,
    })),
    submit,
  };
}

/** Body cho POST /questions (tạo) hoặc PATCH /questions/:id (câu lẻ) */
export function singlePayload(d: Draft, partId: number, submit = false) {
  const q = d.questions[0];
  return {
    partId,
    content: q.content,
    translation: q.translation || undefined,
    audioUrl: q.audioUrl || undefined,
    imageUrl: q.imageUrl || undefined,
    // Có ảnh thì gửi kèm ghi công (null = ảnh tự tải lên, xóa ghi công cũ)
    ...(q.imageUrl ? { imageCredit: q.imageCredit ?? null } : {}),
    explanation: q.explanation || undefined,
    difficulty: q.difficulty || undefined,
    grammarTopicIds: q.grammarTopicIds,
    vocabTopicIds: q.vocabTopicIds,
    questionFormatIds: q.questionFormatIds,
    choices: q.choices,
    submit,
  };
}
