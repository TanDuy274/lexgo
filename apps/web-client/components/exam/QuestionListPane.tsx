import { CheckCircle2, Bookmark, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { quickSaveWord } from "@/lib/vocab-api";
import { CraneIcon } from "@/components/lexgo/crane-icon";
import { cn } from "@/lib/utils";
import { QuestionGroup, QuestionData } from "@/types/exam";
import { useEffect, useRef, useState } from "react";
import { Switch } from "@/components/ui/switch";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";

export function QuestionListPane({
  g,
  isPractice,
  answers,
  select,
  isReview,
  showTranslation,
  hideAssist,
}: {
  g: QuestionGroup;
  isPractice: boolean;
  answers: Record<number, string>;
  select: (qd: QuestionData) => (k: string) => void;
  isReview?: boolean;
  showTranslation?: boolean;
  /** Đề thuộc mục Full test (Full / Mini): không có công tắc dịch câu hỏi / đáp án / giải thích */
  hideAssist?: boolean;
}) {
  // Chuyển sang câu / nhóm khác thì cuộn khung đáp án về đầu (khung này cuộn riêng khi nhóm có nhiều câu)
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [g.id]);

  const [showQTrans, setShowQTrans] = useState<Record<string, boolean>>({});
  const [showOTrans, setShowOTrans] = useState<Record<string, boolean>>({});
  const [showExp, setShowExp] = useState<Record<string, boolean>>({});
  const [showScript, setShowScript] = useState<Record<string, boolean>>({});
  // Bản dịch đáp án lấy theo yêu cầu (câu chưa có trong DB thì AI dịch, server lưu lại): id câu → nhãn → bản dịch
  const [fetchedOptTrans, setFetchedOptTrans] = useState<
    Record<string, Record<string, string>>
  >({});
  const [optTransStatus, setOptTransStatus] = useState<
    Record<string, "loading" | "error">
  >({});
  const [aiExps, setAiExps] = useState<Record<string, string>>({});
  // Giải thích của người soạn: API đề thi không gửi cho học viên (tránh lộ đáp án), lấy qua /explain
  const [authorExps, setAuthorExps] = useState<Record<string, string>>({});
  const [loadingAi, setLoadingAi] = useState<Record<string, boolean>>({});

  // Đáp án đúng: API đề thi không gửi cho học viên → lấy khi câu đã được phép hiện đáp án
  // (luyện: sau khi chọn; xem lại: luôn). Chế độ thi không bao giờ gọi.
  const [answerKey, setAnswerKey] = useState<Record<string, string>>({});
  const correctOf = (qd: QuestionData) => qd.correct ?? answerKey[qd.id];
  /** Lựa chọn sai của học viên (đang hiện phiên bản cũ thì bỏ: AI giải thích theo bản hiện tại) */
  const wrongChoiceOf = (qd: QuestionData) => {
    const picked = answers[qd.n];
    const correct = correctOf(qd);
    return isReview &&
      qd.revisedVersion == null &&
      picked &&
      correct &&
      picked !== correct
      ? picked
      : undefined;
  };
  const needKey = isPractice
    ? g.questions
        .filter(
          (q) =>
            !q.correct &&
            !answerKey[q.id] &&
            (isReview || answers[q.n] != null),
        )
        .map((q) => q.id)
    : [];
  const needKeyStr = needKey.join(",");
  useEffect(() => {
    if (!needKeyStr) return;
    let cancelled = false;
    import("@/lib/api")
      .then(({ apiFetch }) =>
        apiFetch("/api/content-svc/questions/answer-key", {
          method: "POST",
          body: JSON.stringify({ ids: needKeyStr.split(",") }),
        }),
      )
      .then((r) => (r.ok ? r.json() : {}))
      .then((keys: Record<string, string>) => {
        if (!cancelled) setAnswerKey((k) => ({ ...k, ...keys }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [needKeyStr]);

  const isGroupCompleted =
    isReview ||
    (isPractice &&
      g.questions.length > 0 &&
      g.questions.every((q) => answers[q.n] != null));

  // Part 1 / 2 không có bài nghe chung: lời thoại của từng câu là câu hỏi (Part 2) + các đáp án được đọc lên
  const isPart12 = ["part_1", "P1", "part_2", "P2"].includes(g.partCode);

  const toggleQTrans = (id: string) =>
    setShowQTrans((prev) => ({ ...prev, [id]: !prev[id] }));
  const optTransOf = (qd: QuestionData, k: string, own?: string) =>
    own || fetchedOptTrans[qd.id]?.[k];
  const fetchOptTrans = async (qd: QuestionData) => {
    setOptTransStatus((prev) => ({ ...prev, [qd.id]: "loading" }));
    try {
      const { apiFetch } = await import("@/lib/api");
      const res = await apiFetch(
        `/api/content-svc/questions/${qd.id}/translate-choices`,
        { method: "POST" },
      );
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.choices) throw new Error(data?.message);
      const byLabel: Record<string, string> = {};
      for (const c of data.choices as {
        label: string;
        translation: string | null;
      }[])
        if (c.translation) byLabel[c.label] = c.translation;
      setFetchedOptTrans((prev) => ({ ...prev, [qd.id]: byLabel }));
      setOptTransStatus((prev) => {
        const next = { ...prev };
        delete next[qd.id];
        return next;
      });
    } catch (err) {
      console.error(err);
      setOptTransStatus((prev) => ({ ...prev, [qd.id]: "error" }));
    }
  };
  const toggleOTrans = (qd: QuestionData) => {
    const willShow = !showOTrans[qd.id];
    setShowOTrans((prev) => ({ ...prev, [qd.id]: willShow }));
    // Có đáp án chưa được dịch: nhờ AI dịch (lần đầu), lần sau server trả thẳng từ DB
    if (
      willShow &&
      optTransStatus[qd.id] !== "loading" &&
      qd.options.some((o) => !optTransOf(qd, o.k, o.translation))
    )
      fetchOptTrans(qd);
  };
  /** `ai`: hỏi AI giải thích thêm (RAG + nguồn tham chiếu), sinh lần đầu rồi server cache lại.
   *  `chosen`: lựa chọn sai của học viên → AI giải thích vì sao lựa chọn đó sai (FR-18) */
  const fetchExplanation = async (id: string, ai: boolean, chosen?: string) => {
    setLoadingAi((prev) => ({ ...prev, [id]: true }));
    try {
      const { apiFetch } = await import("@/lib/api");
      const query = ai
        ? `?ai=1${chosen ? `&chosen=${encodeURIComponent(chosen)}` : ""}`
        : "";
      const res = await apiFetch(
        `/api/content-svc/questions/${id}/explain${query}`,
        {
          method: "POST",
        },
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data?.kind === "author") {
        setAuthorExps((prev) => ({ ...prev, [id]: data.explanation }));
      } else {
        setAiExps((prev) => ({
          ...prev,
          [id]:
            res.ok && data?.explanation
              ? data.explanation
              : "AI chưa giải thích được câu này, bạn thử lại sau nhé.",
        }));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingAi((prev) => ({ ...prev, [id]: false }));
    }
  };
  const toggleExp = (id: string) => {
    const willShow = !showExp[id];
    setShowExp((prev) => ({ ...prev, [id]: willShow }));
    // Lần đầu mở: lấy giải thích của người soạn (câu chưa có thì server trả giải thích AI)
    if (willShow && !authorExps[id] && !aiExps[id]) fetchExplanation(id, false);
  };

  return (
    <div ref={scrollRef} className="flex-1 space-y-8 overflow-y-auto pr-2">
      {g.questions.map((qd) => {
        const revealed = isPractice && (isReview || answers[qd.n] != null);
        return (
          <div
            key={qd.id}
            data-question-id={qd.id}
            className="question-container space-y-4 border-b pb-6 last:border-0 last:pb-0"
          >
            {/* Render question content for part 3, 4, 6, 7 in the right pane */}
            {isReview && qd.revisedVersion != null && (
              <p className="text-xs text-muted-foreground">
                Câu {qd.n} đã được chỉnh sửa sau khi bạn làm; đang hiện phiên
                bản lúc làm bài (v
                {qd.revisedVersion}).
              </p>
            )}
            {!(g.partCode === "part_5" || g.partCode === "P5") && (
              <div className="text-[15px] font-medium text-foreground whitespace-pre-wrap">
                {!(
                  g.partCode === "part_1" ||
                  g.partCode === "P1" ||
                  g.partCode === "part_2" ||
                  g.partCode === "P2"
                ) && (
                  <>
                    <span className="mr-2 font-bold text-primary">{qd.n}.</span>
                    {qd.content}
                  </>
                )}
              </div>
            )}

            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {/* Chọn đáp án {g.partCode === "part_1" || g.partCode === "P1" || g.partCode === "part_2" || g.partCode === "P2" || g.partCode === "part_5" || g.partCode === "P5" ? `câu ${qd.n}` : ""} */}
            </div>
            <div className="space-y-2.5">
              {qd.options.map((opt) => {
                const selected = answers[qd.n] === opt.k;
                const correct = correctOf(qd);
                // Chưa có đáp án (đang tải) thì chưa tô màu
                const isCorrect = revealed && !!correct && opt.k === correct;
                const isWrong =
                  revealed && !!correct && selected && opt.k !== correct;
                return (
                  <button
                    type="button"
                    key={opt.k}
                    disabled={revealed}
                    onClick={() => select(qd)(opt.k)}
                    className={cn(
                      "group flex w-full items-center gap-3 rounded-xl border-2 bg-card p-3.5 text-left transition-all cursor-pointer disabled:cursor-default",
                      !revealed && "hover:border-primary/40 hover:bg-primary/5",
                      selected && !revealed && "border-primary bg-primary/5",
                      isCorrect && "border-success bg-success/10",
                      isWrong && "border-destructive bg-destructive/10",
                    )}
                  >
                    <div
                      className={cn(
                        "grid h-10 w-10 shrink-0 place-items-center rounded-lg border font-display font-bold transition",
                        selected &&
                          !revealed &&
                          "border-primary bg-primary text-primary-foreground",
                        isCorrect &&
                          "border-success bg-success text-success-foreground",
                        isWrong &&
                          "border-destructive bg-destructive text-destructive-foreground",
                        !selected &&
                          !isCorrect &&
                          !isWrong &&
                          "border-border bg-muted text-muted-foreground group-hover:border-primary/40 group-hover:text-primary",
                      )}
                    >
                      {opt.k}
                    </div>
                    <div className="min-w-0 flex-1 text-sm font-medium sm:text-base">
                      {!isPart12 && opt.t}
                    </div>
                    {isCorrect && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Toggle Switches */}
            {!hideAssist && (
              <div className="mt-4 flex flex-wrap items-center gap-6 border-t pt-4">
                <div className="flex items-center space-x-2">
                  <Switch
                    id={`qtrans-${qd.id}`}
                    checked={showQTrans[qd.id] || false}
                    onCheckedChange={() => toggleQTrans(qd.id)}
                    disabled={!isGroupCompleted}
                  />
                  <label
                    htmlFor={`qtrans-${qd.id}`}
                    className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                  >
                    Dịch câu hỏi
                  </label>
                </div>

                <div className="flex items-center space-x-2">
                  <Switch
                    id={`otrans-${qd.id}`}
                    checked={showOTrans[qd.id] || false}
                    onCheckedChange={() => toggleOTrans(qd)}
                    disabled={!isGroupCompleted}
                  />
                  <label
                    htmlFor={`otrans-${qd.id}`}
                    className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                  >
                    Dịch đáp án
                  </label>
                </div>

                {isPart12 && (
                  <div className="flex items-center space-x-2">
                    <Switch
                      id={`script-${qd.id}`}
                      checked={showScript[qd.id] || false}
                      onCheckedChange={() =>
                        setShowScript((prev) => ({
                          ...prev,
                          [qd.id]: !prev[qd.id],
                        }))
                      }
                      disabled={!isGroupCompleted}
                    />
                    <label
                      htmlFor={`script-${qd.id}`}
                      className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                    >
                      Transcript
                    </label>
                  </div>
                )}

                {/* Luôn hiện nút AI Giải thích nếu đã làm xong câu */}
                <div className="flex items-center space-x-2">
                  <Switch
                    id={`exp-${qd.id}`}
                    checked={showExp[qd.id] || false}
                    onCheckedChange={() => toggleExp(qd.id)}
                    disabled={!isGroupCompleted || loadingAi[qd.id]}
                  />
                  <label
                    htmlFor={`exp-${qd.id}`}
                    className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer flex items-center gap-1.5"
                  >
                    Giải thích
                  </label>
                </div>
              </div>
            )}

            {/* Toggled Contents */}
            <div className="space-y-4">
              {isPart12 && showScript[qd.id] && (
                <div className="mt-4 rounded-lg border bg-muted/30 p-3">
                  <div className="mb-1 text-xs font-semibold text-primary">
                    Transcript:
                  </div>
                  <div className="space-y-1 text-sm">
                    {qd.content && (
                      <div className="font-medium">{qd.content}</div>
                    )}
                    {qd.options.map((opt) => (
                      <div
                        key={`script-${opt.k}`}
                        className={cn(
                          "text-muted-foreground",
                          correctOf(qd) === opt.k &&
                            "font-semibold text-success",
                        )}
                      >
                        <span className="mr-1 font-semibold">{opt.k}.</span>
                        {opt.t}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(showTranslation || showQTrans[qd.id]) && qd.translation && (
                <div className="rounded-lg bg-muted/30 p-3 mt-4 border">
                  <div className="text-xs font-semibold text-primary mb-1">
                    Dịch câu hỏi:
                  </div>
                  <div className="text-sm text-muted-foreground italic font-normal">
                    {qd.translation}
                  </div>
                </div>
              )}

              {(showTranslation || showOTrans[qd.id]) &&
                (qd.options.some((o) => optTransOf(qd, o.k, o.translation)) ||
                  optTransStatus[qd.id]) && (
                  <div className="rounded-lg bg-muted/30 p-3 mt-2 border">
                    <div className="text-xs font-semibold text-primary mb-2">
                      Dịch đáp án:
                    </div>
                    {optTransStatus[qd.id] === "loading" ? (
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> AI đang
                        dịch đáp án…
                      </div>
                    ) : optTransStatus[qd.id] === "error" ? (
                      <div className="flex items-center gap-2 text-sm text-destructive">
                        AI chưa dịch được đáp án.
                        <button
                          type="button"
                          onClick={() => fetchOptTrans(qd)}
                          className="font-semibold underline"
                        >
                          Thử lại
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {qd.options.map((opt) => {
                          const vi = optTransOf(qd, opt.k, opt.translation);
                          return vi ? (
                            <div
                              key={`trans-${opt.k}`}
                              className="text-sm text-muted-foreground"
                            >
                              <span className="font-semibold text-foreground/80 mr-1">
                                {opt.k}.
                              </span>
                              {vi}
                            </div>
                          ) : null;
                        })}
                      </div>
                    )}
                  </div>
                )}

              {/* AI explanation */}
              {revealed && (showExp[qd.id] || showTranslation) && (
                <div className="mt-2 rounded-xl border bg-linear-to-br from-primary/5 to-accent/5 p-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="grid h-7 w-7 place-items-center rounded-lg bg-primary text-primary-foreground">
                        <CraneIcon className="size-3.5" />
                      </div>
                      <div className="text-sm font-display font-semibold">
                        Giải thích
                      </div>
                    </div>
                    <SaveAnswerWordButton qd={qd} correctKey={correctOf(qd)} />
                  </div>
                  <div className="text-sm leading-relaxed text-foreground/90">
                    {correctOf(qd) && (
                      <div className="mb-1">
                        Đáp án đúng:{" "}
                        <span className="font-semibold text-success">
                          {correctOf(qd)}
                        </span>
                      </div>
                    )}
                    {(authorExps[qd.id] || qd.explanation)?.trim() && (
                      <div className="rich-text mt-2">
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm, remarkMath]}
                          rehypePlugins={[rehypeKatex]}
                        >
                          {authorExps[qd.id] || qd.explanation}
                        </ReactMarkdown>
                      </div>
                    )}
                    {loadingAi[qd.id] ? (
                      <div className="mt-3 flex items-center gap-2">
                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                        <span className="animate-pulse text-sm text-muted-foreground">
                          AI đang tra kho tri thức và giải thích…
                        </span>
                      </div>
                    ) : aiExps[qd.id] ? (
                      <div className="mt-3 border-t pt-3">
                        <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-primary">
                          <CraneIcon className="size-3.5" />
                          AI giải thích thêm
                        </div>
                        <div className="rich-text">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm, remarkMath]}
                            rehypePlugins={[rehypeKatex]}
                          >
                            {aiExps[qd.id]}
                          </ReactMarkdown>
                        </div>
                      </div>
                    ) : (
                      (authorExps[qd.id] || qd.explanation)?.trim() && (
                        <button
                          type="button"
                          onClick={() =>
                            fetchExplanation(qd.id, true, wrongChoiceOf(qd))
                          }
                          className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                        >
                          <CraneIcon className="size-3.5 text-secondary" />
                          Hỏi AI giải thích thêm
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Lưu đáp án đúng vào Sổ tay lưu trữ khi nó là một từ / cụm ngắn (Part 5, 6). Câu chứa chỗ trống được
 * điền đáp án để làm câu ví dụ.
 */
function SaveAnswerWordButton({
  qd,
  correctKey,
}: {
  qd: QuestionData;
  correctKey?: string;
}) {
  const [saving, setSaving] = useState(false);
  const word = qd.options
    .find((o) => o.k === correctKey)
    ?.t?.trim()
    .replace(/[.,;:!?]+$/, "");
  if (!word || word.split(/\s+/).length > 3 || word.length > 40) return null;

  const example = qd.content
    ?.replace(/[-_]{3,}|\(\s*\)|\{\{\d+\}\}/, word)
    .replace(/[*#>`]/g, "")
    .trim();

  const save = async () => {
    setSaving(true);
    try {
      // Từ có trong kho thì backend dùng lại từ đó (kèm nghĩa); chưa có thì tạo từ cá nhân
      const res = await quickSaveWord({
        word,
        exampleSentence: example && example.length <= 300 ? example : undefined,
      });
      toast.success(
        res.alreadySaved
          ? `"${word}" đã có trong Sổ tay lưu trữ`
          : `Đã lưu "${word}" vào Sổ tay lưu trữ${
              res.source === "personal"
                ? ". Mở Từ vựng của tôi để thêm nghĩa."
                : ""
            }`,
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <button
      type="button"
      title="Lưu từ đáp án vào Sổ tay lưu trữ (Từ vựng của tôi)"
      disabled={saving}
      className="flex items-center gap-1.5 rounded-md bg-accent/10 px-2 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent/20 disabled:opacity-60"
      onClick={save}
    >
      <Bookmark className="h-3.5 w-3.5" />
      Lưu “{word}”
    </button>
  );
}
