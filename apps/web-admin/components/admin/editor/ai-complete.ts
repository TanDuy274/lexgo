// "AI làm phần còn thiếu" trong trình soạn: chỉ điền ô đang trống, theo thứ tự làm của người soạn
// (câu mô tả P1 → audio → giải thích → nhãn). Ô người soạn đã nhập giữ nguyên; ô AI điền có dấu "AI".
import { fetchApi } from "@/lib/api";
import {
  draftExplanation,
  photoStatements,
  suggestLabels,
  textToSpeech,
  type AiContext,
  type ExplanationDraft,
} from "./ai-assist";
import { FORMATS_BY_PART, type Draft, type DraftQuestion } from "./editor-types";
import { markAi, type Taxonomy } from "./question-card";

export type CompleteTask = {
  label: string;
  /** Số lượt LLM (TTS không tính) */
  calls: number;
  run: (d: Draft) => Promise<Draft>;
};

const filled = (q: DraftQuestion) => q.choices.some((c) => c.content.trim());
const hasCorrect = (q: DraftQuestion) => q.choices.some((c) => c.isCorrect);
const needsLabels = (q: DraftQuestion) =>
  !q.difficulty || (!q.grammarTopicIds.length && !q.vocabTopicIds.length && !q.questionFormatIds.length);
const setQ = (d: Draft, i: number, q: DraftQuestion): Draft => ({
  ...d,
  questions: d.questions.map((x, j) => (j === i ? q : x)),
});
const withSources = (e: ExplanationDraft) =>
  e.sources.length ? `${e.explanation}\n\n**Nguồn tham chiếu:** ${e.sources.join("; ")}` : e.explanation;

const GROUP = ["P3", "P4", "P6", "P7"];

export function completionPlan(d: Draft, taxonomy: Taxonomy, ctx: AiContext): CompleteTask[] {
  const part = d.part;
  const tasks: CompleteTask[] = [];
  const isGroup = GROUP.includes(part);
  const q0 = d.questions[0];

  // 1. Part 1: 4 câu mô tả từ ảnh
  const statements = part === "P1" && !!q0.imageUrl && !filled(q0);
  if (statements)
    tasks.push({
      label: "Viết 4 câu mô tả",
      calls: 1,
      run: async (cur) => {
        const q = cur.questions[0];
        const s = await photoStatements(q.imageUrl, q.difficulty);
        return setQ(cur, 0, {
          ...q,
          choices: s.choices,
          translation: q.translation || s.translation || "",
          difficulty: q.difficulty || s.difficulty,
          aiFilled: markAi(q, ["choices"]),
        });
      },
    });

  // 2. Audio: câu lẻ P1/P2 đọc câu hỏi + phương án; P3/P4 đọc transcript
  if ((part === "P1" || part === "P2") && !q0.audioUrl && (filled(q0) || statements) && (part === "P1" || q0.content.trim()))
    tasks.push({
      label: "Tạo audio",
      calls: 0,
      run: async (cur) => {
        const q = cur.questions[0];
        const { audioUrl } = await textToSpeech({ part, content: q.content, choices: q.choices });
        return setQ(cur, 0, { ...q, audioUrl, aiFilled: markAi(q, ["audioUrl"]) });
      },
    });
  if ((part === "P3" || part === "P4") && !d.audioUrl && d.transcript.trim())
    tasks.push({
      label: "Tạo audio bài nghe",
      calls: 0,
      run: async (cur) => {
        const { audioUrl } = await textToSpeech({ part, transcript: cur.transcript });
        return { ...cur, audioUrl };
      },
    });

  // 3. Giải thích: câu lẻ 1 lượt mỗi câu; nhóm câu 1 lượt cho cả nhóm
  const needExplain = d.questions.some((q) => !q.explanation.trim() && (hasCorrect(q) || statements));
  if (needExplain && !isGroup)
    tasks.push({
      label: "Viết giải thích",
      calls: 1,
      run: async (cur) => {
        const q = cur.questions[0];
        const e = await draftExplanation(part, q, ctx);
        return setQ(cur, 0, { ...q, explanation: withSources(e), aiFilled: markAi(q, ["explanation"]) });
      },
    });
  if (needExplain && isGroup && d.questions.every(hasCorrect))
    tasks.push({
      label: "Viết giải thích cả nhóm",
      calls: 1,
      run: async (cur) => {
        const res: { explanations: ExplanationDraft[] } = await fetchApi("/ai-svc/assist/group-explanation", {
          method: "POST",
          body: JSON.stringify({
            part,
            passage: ctx.passage || undefined,
            transcript: ctx.transcript || undefined,
            questions: cur.questions.map((q) => ({ content: q.content, choices: q.choices })),
          }),
        });
        return {
          ...cur,
          questions: cur.questions.map((q, i) =>
            q.explanation.trim() || !res.explanations[i]
              ? q
              : { ...q, explanation: withSources(res.explanations[i]), aiFilled: markAi(q, ["explanation"]) },
          ),
        };
      },
    });

  // 4. Nhãn: chỉ điền phần còn trống của từng câu
  const formats = taxonomy.formats.filter((f) => FORMATS_BY_PART[part].includes(f.code));
  d.questions.forEach((q, i) => {
    if (!needsLabels(q) || (!filled(q) && !(i === 0 && statements))) return;
    tasks.push({
      label: d.questions.length > 1 ? `Gắn nhãn câu ${i + 1}` : "Gắn nhãn",
      calls: 1,
      run: async (cur) => {
        const c = cur.questions[i];
        const s = await suggestLabels(part, c, ctx, { grammar: taxonomy.grammar, vocab: taxonomy.vocab, formats });
        return setQ(cur, i, {
          ...c,
          difficulty: c.difficulty || s.difficulty || "",
          grammarTopicIds: c.grammarTopicIds.length ? c.grammarTopicIds : s.grammarTopicIds,
          vocabTopicIds: c.vocabTopicIds.length ? c.vocabTopicIds : s.vocabTopicIds,
          questionFormatIds: c.questionFormatIds.length ? c.questionFormatIds : s.questionFormatIds,
          aiLabels: {
            difficulty: s.difficulty,
            grammarTopicIds: s.grammarTopicIds,
            vocabTopicIds: s.vocabTopicIds,
            questionFormatIds: s.questionFormatIds,
          },
          aiFilled: markAi(c, ["labels"]),
        });
      },
    });
  });
  return tasks;
}
