// Gọi AI hỗ trợ soạn câu (ai-svc /assist/*). AI chỉ gợi ý; người soạn quyết định giữ hay sửa.
import { fetchApi } from "@/lib/api";
import type { PartCode } from "@/lib/content";
import type { DraftChoice, DraftQuestion } from "./editor-types";

export type LabelSet = {
  difficulty: string | null;
  grammarTopicIds: number[];
  vocabTopicIds: number[];
  questionFormatIds: number[];
};
export type LabelSuggestion = LabelSet & { confidence: number; reason: string };
export type ExplanationDraft = { explanation: string; sources: string[] };

/** Ngữ cảnh nhóm gửi kèm để AI hiểu câu hỏi (đoạn văn / transcript) */
export type AiContext = {
  passage?: string;
  transcript?: string;
  /** Mã chủ đề ngữ pháp đã gắn cho câu: RAG lấy trước tài liệu cùng chủ đề */
  grammarTopicCodes?: string[];
};

type Option = { id: number; name: string; code?: string };

const body = (part: PartCode, q: DraftQuestion, ctx: AiContext) => ({
  part,
  content: q.content,
  choices: q.choices,
  passage: ctx.passage || undefined,
  transcript: ctx.transcript || undefined,
  grammarTopicCodes: ctx.grammarTopicCodes ?? [],
});

export const suggestLabels = (
  part: PartCode,
  q: DraftQuestion,
  ctx: AiContext,
  options: { grammar: Option[]; vocab: Option[]; formats: Option[] },
): Promise<LabelSuggestion> =>
  fetchApi("/ai-svc/assist/labels", {
    method: "POST",
    body: JSON.stringify({
      ...body(part, q, ctx),
      grammar: options.grammar.map(({ id, name }) => ({ id, name })),
      vocab: options.vocab.map(({ id, name }) => ({ id, name })),
      formats: options.formats.map(({ id, name, code }) => ({
        id,
        name,
        code,
      })),
    }),
  });

export const draftExplanation = (
  part: PartCode,
  q: DraftQuestion,
  ctx: AiContext,
): Promise<ExplanationDraft> =>
  fetchApi("/ai-svc/assist/explanation", {
    method: "POST",
    body: JSON.stringify(body(part, q, ctx)),
  });

export const textToSpeech = (payload: {
  part: PartCode;
  transcript?: string;
  content?: string;
  choices?: DraftChoice[];
}): Promise<{ audioUrl: string }> =>
  fetchApi("/ai-svc/assist/tts", {
    method: "POST",
    body: JSON.stringify(payload),
  });

/** Part 1: AI nhìn ảnh (bản đen trắng) viết 4 câu mô tả, 1 câu đúng; người soạn xem lại rồi lưu */
export const photoStatements = (
  imageUrl: string,
  difficulty?: string,
): Promise<{ choices: DraftChoice[]; translation: string | null; difficulty: string }> =>
  fetchApi("/ai-svc/assist/photo-statements", {
    method: "POST",
    body: JSON.stringify({ image_url: imageUrl, difficulty: difficulty || "medium" }),
  });

export const labelsOf = (q: DraftQuestion): LabelSet => ({
  difficulty: q.difficulty || null,
  grammarTopicIds: q.grammarTopicIds,
  vocabTopicIds: q.vocabTopicIds,
  questionFormatIds: q.questionFormatIds,
});

/** Sau khi lưu: ghi lại người soạn giữ hay sửa nhãn AI (số liệu tỉ lệ chấp nhận). Lỗi thì bỏ qua. */
export function sendLabelFeedback(
  part: PartCode,
  saved: { id?: string }[],
  drafts: DraftQuestion[],
) {
  drafts.forEach((q, i) => {
    const id = saved[i]?.id;
    if (!q.aiLabels || !id) return;
    fetchApi("/ai-svc/assist/label-feedback", {
      method: "POST",
      body: JSON.stringify({
        questionId: id,
        part,
        suggested: q.aiLabels,
        final: labelsOf(q),
      }),
      silent: true,
    }).catch(() => {});
  });
}
