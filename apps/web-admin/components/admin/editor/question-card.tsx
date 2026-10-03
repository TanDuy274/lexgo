"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Loader2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ReviewBadge } from "@/components/admin/status";
import {
  DIFFICULTY_LABELS,
  plainText,
  type PartCode,
  type ReviewStatus,
  type Topic,
} from "@/lib/content";
import { cn } from "@/lib/utils";
import {
  ChipSelect,
  ChoicesEditor,
  Field,
  MarkedTextarea,
  AiMark,
  MediaField,
} from "./fields";
import { FORMATS_BY_PART, type DraftQuestion } from "./editor-types";
import { PhotoField } from "./photo-field";
import {
  draftExplanation,
  photoStatements,
  suggestLabels,
  textToSpeech,
  type AiContext,
  type ExplanationDraft,
} from "./ai-assist";

export type Taxonomy = {
  grammar: Topic[];
  vocab: Topic[];
  formats: { id: number; code: string; name: string }[];
};

/** Soạn một câu: đề bài, media theo Part, đáp án, giải thích và nhãn. */
/** Ô có thể do AI điền (dấu "AI" tới khi người soạn sửa) */
export type AiField = "choices" | "audioUrl" | "explanation" | "labels";
const LABEL_KEYS: (keyof DraftQuestion)[] = [
  "difficulty",
  "grammarTopicIds",
  "vocabTopicIds",
  "questionFormatIds",
];

export const markAi = (q: DraftQuestion, fields: AiField[]) => [
  ...new Set([...(q.aiFilled ?? []), ...fields]),
];

/** Dòng tóm tắt nhãn: độ khó · dạng câu · chủ đề */
function labelSummary(
  q: DraftQuestion,
  taxonomy: Taxonomy,
  formats: { id: number; name: string }[],
) {
  const names = (ids: number[], opts: { id: number; name: string }[]) =>
    opts.filter((o) => ids.includes(o.id)).map((o) => o.name);
  const parts = [
    q.difficulty
      ? DIFFICULTY_LABELS[q.difficulty as keyof typeof DIFFICULTY_LABELS]
      : "",
    ...names(q.questionFormatIds, formats),
    ...names(q.grammarTopicIds, taxonomy.grammar),
    ...names(q.vocabTopicIds, taxonomy.vocab),
  ].filter(Boolean);
  return parts.length
    ? parts.join(" · ")
    : "Chưa gắn nhãn: bấm Sửa hoặc AI gắn nhãn";
}

export function QuestionCard({
  part,
  index,
  q,
  onChange,
  taxonomy,
  inGroup,
  onMove,
  onRemove,
  collapsed = false,
  onToggle,
  aiContext = {},
}: {
  part: PartCode;
  index: number;
  q: DraftQuestion;
  onChange: (q: DraftQuestion) => void;
  taxonomy: Taxonomy;
  inGroup: boolean;
  onMove?: (dir: -1 | 1) => void;
  onRemove?: () => void;
  /** Thu gọn (chỉ dùng trong nhóm câu): chỉ hiện dòng tóm tắt */
  collapsed?: boolean;
  onToggle?: () => void;
  /** Đoạn văn / transcript của nhóm, gửi kèm khi nhờ AI */
  aiContext?: AiContext;
}) {
  const set = <K extends keyof DraftQuestion>(k: K, v: DraftQuestion[K]) =>
    onChange({
      ...q,
      [k]: v,
      aiFilled: q.aiFilled?.filter(
        (f) => f !== k && !(f === "labels" && LABEL_KEYS.includes(k)),
      ),
    });
  const ai = (k: AiField) => !!q.aiFilled?.includes(k);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const formats = taxonomy.formats.filter((f) =>
    FORMATS_BY_PART[part].includes(f.code),
  );

  // AI chỉ gợi ý: nhãn điền thẳng vào ô (người soạn sửa được), giải thích hiện bản nháp để chọn dùng
  const [aiBusy, setAiBusy] = useState<
    "labels" | "explain" | "tts" | "photo" | null
  >(null);
  const [labelNote, setLabelNote] = useState<string | null>(null);
  const [explainDraft, setExplainDraft] = useState<ExplanationDraft | null>(
    null,
  );
  const runAi = async (
    kind: NonNullable<typeof aiBusy>,
    fn: () => Promise<void>,
  ) => {
    setAiBusy(kind);
    try {
      await fn();
    } catch {
      // fetchApi đã báo lỗi
    } finally {
      setAiBusy(null);
    }
  };
  // Part 6 không có đề bài riêng → nói rõ câu này điền chỗ trống nào
  const qForAi =
    part === "P6" && !q.content.trim()
      ? { ...q, content: `Điền vào chỗ trống {{${index + 1}}} trong đoạn văn.` }
      : q;
  const aiLabels = () =>
    runAi("labels", async () => {
      const s = await suggestLabels(part, qForAi, aiContext, {
        grammar: taxonomy.grammar,
        vocab: taxonomy.vocab,
        formats,
      });
      const labels = {
        difficulty: s.difficulty,
        grammarTopicIds: s.grammarTopicIds,
        vocabTopicIds: s.vocabTopicIds,
        questionFormatIds: s.questionFormatIds,
      };
      onChange({
        ...q,
        ...labels,
        difficulty: s.difficulty ?? "",
        aiLabels: labels,
        aiFilled: markAi(q, ["labels"]),
      });
      setLabelNote(
        `AI gợi ý · độ tin cậy ${s.confidence}%${s.reason ? ` · ${s.reason}` : ""}`,
      );
    });
  const aiExplain = () =>
    runAi("explain", async () =>
      setExplainDraft(
        await draftExplanation(part, qForAi, {
          ...aiContext,
          grammarTopicCodes: taxonomy.grammar
            .filter((t) => q.grammarTopicIds.includes(t.id) && t.code)
            .map((t) => t.code!),
        }),
      ),
    );
  // Part 1: điền 4 câu mô tả từ ảnh (đáp án đúng đã đánh dấu), giữ độ khó người soạn đã chọn
  const aiPhoto = () =>
    runAi("photo", async () => {
      const s = await photoStatements(q.imageUrl, q.difficulty);
      onChange({
        ...q,
        choices: s.choices,
        translation: q.translation || s.translation || "",
        difficulty: q.difficulty || s.difficulty,
        aiFilled: markAi(q, ["choices"]),
      });
    });
  const aiAudio = () =>
    runAi("tts", async () => {
      const { audioUrl } = await textToSpeech({
        part,
        content: q.content,
        choices: q.choices,
      });
      onChange({ ...q, audioUrl, aiFilled: markAi(q, ["audioUrl"]) });
    });
  const aiButton = (
    kind: NonNullable<typeof aiBusy>,
    label: string,
    onClick: () => void,
  ) => (
    <Button
      type="button"
      variant="outline"
      size="xs"
      disabled={aiBusy !== null}
      onClick={onClick}
    >
      {aiBusy === kind ? <Loader2 className="animate-spin" /> : <Sparkles />}
      {label}
    </Button>
  );

  const stem = (() => {
    if (part === "P1")
      return (
        <Field
          label="Ảnh"
          required
          hint="Tự tải lên (ảnh tự chụp / có giấy phép mở) hoặc chọn từ Unsplash. Học viên thấy ảnh đen trắng như đề in."
        >
          <PhotoField
            value={q.imageUrl}
            credit={q.imageCredit ?? null}
            onChange={(imageUrl, imageCredit) =>
              onChange({ ...q, imageUrl, imageCredit })
            }
          />
        </Field>
      );
    if (part === "P2")
      return (
        <Field
          label="Câu hỏi (transcript)"
          required
          hint="Không in cho học viên; dùng để xem lại và tạo audio."
        >
          <Input
            value={q.content}
            onChange={(e) => set("content", e.target.value)}
            placeholder="When does the delivery truck arrive?"
          />
        </Field>
      );
    if (part === "P5")
      return (
        <Field
          label="Câu có chỗ trống"
          required
          hint="Bấm “Chỗ trống” để chèn ------- đúng chuẩn."
        >
          <MarkedTextarea
            value={q.content}
            onChange={(v) => set("content", v)}
            rows={2}
            inserts={[
              { label: "Chỗ trống", text: "-------", title: "Chèn chỗ trống" },
            ]}
            placeholder="The budget revisions will be reviewed at the ------- board session."
          />
        </Field>
      );
    if (part === "P6")
      return (
        <p className="text-xs text-muted-foreground">
          Câu {index + 1} điền vào chỗ trống <b>{`{{${index + 1}}}`}</b> trong
          đoạn văn; đáp án là từ, cụm từ hoặc cả câu.
        </p>
      );
    return (
      <Field label="Câu hỏi" required>
        <Input
          value={q.content}
          onChange={(e) => set("content", e.target.value)}
          placeholder="What is the purpose of the message?"
        />
      </Field>
    );
  })();

  return (
    <section
      className={cn(
        "flex flex-col gap-4 rounded-xl border bg-card p-4",
        inGroup && "border-l-4 border-l-primary/40",
        collapsed && "gap-0 py-2.5",
      )}
    >
      <div className="flex items-center gap-2">
        {onToggle ? (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={!collapsed}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
          >
            <ChevronRight
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform",
                !collapsed && "rotate-90",
              )}
            />
            <h3 className="shrink-0 font-display text-base font-bold">
              Câu {index + 1}
            </h3>
            {collapsed && <Summary part={part} q={q} />}
          </button>
        ) : (
          <h3 className="font-display text-base font-bold">
            {inGroup ? `Câu ${index + 1}` : "Câu hỏi"}
          </h3>
        )}
        {q.code && !inGroup && (
          <span className="font-mono text-xs text-muted-foreground">
            {q.code}
          </span>
        )}
        {q.reviewStatus && (
          <ReviewBadge
            status={q.reviewStatus as ReviewStatus}
            className="shrink-0"
          />
        )}
        {inGroup && (
          <div className="ml-auto flex shrink-0 gap-0.5">
            {onMove && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Lên"
                  onClick={() => onMove(-1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Xuống"
                  onClick={() => onMove(1)}
                >
                  <ArrowDown />
                </Button>
              </>
            )}
            {onRemove && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Bỏ câu này"
                onClick={onRemove}
              >
                <Trash2 />
              </Button>
            )}
          </div>
        )}
      </div>

      {!collapsed && (
        <>
          {q.reviewNote && q.reviewStatus === "rejected" && (
            <p className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-[13px]">
              <b>Lý do trả lại:</b> {q.reviewNote}
            </p>
          )}

          {stem}

          <Field
            label={
              part === "P1"
                ? "4 câu mô tả (transcript)"
                : part === "P2"
                  ? "3 câu trả lời (transcript)"
                  : "Đáp án"
            }
            required
            ai={ai("choices")}
            action={
              part === "P1" && q.imageUrl
                ? aiButton("photo", "AI viết 4 câu", aiPhoto)
                : undefined
            }
          >
            <ChoicesEditor
              choices={q.choices}
              onChange={(c) => set("choices", c)}
              placeholder={
                part === "P1" ? "They're sitting at a table." : undefined
              }
            />
          </Field>

          {(part === "P1" || part === "P2") && (
            <Field
              label="Audio"
              required
              ai={ai("audioUrl")}
              hint={
                part === "P1"
                  ? "Đọc 4 câu mô tả (A)–(D) ở trên. Tải file lên, hoặc để AI tạo giọng đọc."
                  : "Đọc câu hỏi và 3 câu trả lời ở trên. Tải file lên, hoặc để AI tạo giọng đọc."
              }
              action={aiButton("tts", "AI tạo audio", aiAudio)}
            >
              <MediaField
                kind="audio"
                folder="questions"
                value={q.audioUrl}
                onChange={(v) => set("audioUrl", v)}
              />
            </Field>
          )}

          <Field
            label="Giải thích"
            ai={ai("explanation")}
            hint="Học viên xem khi xem lại câu sai. Bắt buộc khi duyệt."
            action={aiButton("explain", "AI viết giải thích", aiExplain)}
          >
            <textarea
              value={q.explanation}
              onChange={(e) => set("explanation", e.target.value)}
              rows={3}
              className="rounded-lg border bg-card px-3 py-2 text-sm leading-6 outline-none focus:ring-3 focus:ring-ring/30"
            />
            {explainDraft && (
              <div className="flex flex-col gap-2 rounded-lg border border-dashed border-primary/50 bg-primary/5 px-3 py-2 text-sm">
                <span className="text-xs font-semibold text-primary">
                  Bản nháp của AI, đọc kỹ trước khi dùng
                </span>
                <p className="whitespace-pre-line leading-6">
                  {explainDraft.explanation}
                </p>
                {explainDraft.sources.length > 0 && (
                  <span className="text-xs text-muted-foreground">
                    Tham khảo kho tri thức: {explainDraft.sources.join("; ")}
                  </span>
                )}
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="xs"
                    onClick={() => {
                      onChange({
                        ...q,
                        explanation: explainDraft.explanation,
                        aiFilled: markAi(q, ["explanation"]),
                      });
                      setExplainDraft(null);
                    }}
                  >
                    {q.explanation.trim()
                      ? "Thay bản hiện tại"
                      : "Dùng bản này"}
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => setExplainDraft(null)}
                  >
                    Bỏ
                  </Button>
                </div>
              </div>
            )}
          </Field>

          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <span className="text-sm font-semibold">Nhãn</span>
            {ai("labels") && <AiMark />}
            <button
              type="button"
              onClick={() => setLabelsOpen(!labelsOpen)}
              className="min-w-0 flex-1 cursor-pointer truncate text-left text-xs text-muted-foreground hover:text-foreground"
              title="Bấm để sửa nhãn"
            >
              {labelSummary(q, taxonomy, formats)}
            </button>
            <div className="ml-auto flex gap-1">
              {aiButton("labels", "AI gắn nhãn", aiLabels)}
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setLabelsOpen(!labelsOpen)}
              >
                {labelsOpen ? "Thu gọn" : "Sửa"}
              </Button>
            </div>
          </div>
          {labelNote && (
            <span className="text-xs leading-4 text-muted-foreground">
              {labelNote}. Kiểm tra lại trước khi gửi duyệt.
            </span>
          )}

          {labelsOpen && (
            <>
              <div className="grid gap-4 md:grid-cols-[160px_1fr]">
                <Field label="Độ khó" hint="Bắt buộc khi duyệt.">
                  <select
                    value={q.difficulty}
                    onChange={(e) => set("difficulty", e.target.value)}
                    className="h-9 rounded-lg border bg-card px-2 text-sm"
                  >
                    <option value="">Chưa chọn</option>
                    {Object.entries(DIFFICULTY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </Field>
                {formats.length > 0 && (
                  <Field label="Dạng câu">
                    <ChipSelect
                      options={formats}
                      value={q.questionFormatIds}
                      onChange={(v) => set("questionFormatIds", v)}
                    />
                  </Field>
                )}
              </div>
              {/* Chủ điểm ngữ pháp chỉ dành cho câu kiểm tra ngữ pháp (Part 5/6); câu cũ đã gắn thì vẫn hiện để gỡ */}
              {(part === "P5" ||
                part === "P6" ||
                q.grammarTopicIds.length > 0) && (
                <Field
                  label="Chủ đề ngữ pháp"
                  hint={
                    part === "P5" || part === "P6"
                      ? "Part 5/6 cần ít nhất 1 chủ đề ngữ pháp hoặc từ vựng."
                      : "Part này không kiểm tra ngữ pháp: nên bỏ chủ đề ngữ pháp."
                  }
                >
                  <ChipSelect
                    options={taxonomy.grammar}
                    value={q.grammarTopicIds}
                    onChange={(v) => set("grammarTopicIds", v)}
                  />
                </Field>
              )}
              <Field label="Chủ đề từ vựng">
                <ChipSelect
                  options={taxonomy.vocab}
                  value={q.vocabTopicIds}
                  onChange={(v) => set("vocabTopicIds", v)}
                />
              </Field>
            </>
          )}
          <Field label="Bản dịch câu hỏi (tùy chọn)">
            <Input
              value={q.translation}
              onChange={(e) => set("translation", e.target.value)}
            />
          </Field>
        </>
      )}
    </section>
  );
}

/** Dòng tóm tắt khi câu đang thu gọn: đề bài, đáp án đúng, những gì còn thiếu. */
function Summary({ part, q }: { part: PartCode; q: DraftQuestion }) {
  const right = q.choices.find((c) => c.isCorrect);
  const gaps = [
    !right && "đáp án đúng",
    q.choices.some((c) => !c.content.trim()) && "đáp án trống",
    !q.difficulty && "độ khó",
    !q.explanation.trim() && "giải thích",
  ].filter(Boolean) as string[];
  const text =
    part === "P6"
      ? `Chỗ trống {{…}}`
      : plainText(q.content) || "Chưa có câu hỏi";
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3 text-sm font-normal">
      <span className="min-w-0 flex-1 truncate text-muted-foreground">
        {text}
      </span>
      {right && (
        <span className="shrink-0 text-xs">
          Đáp án <b>{right.label}</b>
        </span>
      )}
      {gaps.length > 0 && (
        <span className="shrink-0 rounded-md border border-dashed border-warning px-1.5 text-[11px] font-semibold text-warning-foreground">
          Thiếu {gaps.join(", ")}
        </span>
      )}
    </span>
  );
}
