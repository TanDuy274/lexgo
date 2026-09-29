"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import {
  ArrowUp,
  Check,
  ChevronDown,
  Circle,
  Loader2,
  Newspaper,
  Plus,
  RotateCcw,
  Route,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  STEP_LABEL,
  TOOL_LABEL,
  acceptRecommendation,
  runCoach,
  type CoachAction,
  type CoachContext,
  type CoachMessage,
  type CoachReply,
  type CoachStep,
} from "@/lib/coach-api";
import { CraneIcon } from "@/components/lexgo/crane-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const SUGGESTIONS = [
  "Hôm nay tôi nên học gì?",
  "Tôi đang ở chặng nào của lộ trình?",
  "Tôi đang được khoảng bao nhiêu điểm?",
  "Tôi hay mắc kiểu lỗi nào?",
  "Bài gần nhất tôi sai những câu nào?",
  "Làm sao nghe Part 3 tốt hơn?",
];
/** Giữ tối đa bấy nhiêu lượt trong bộ nhớ trình duyệt */
const MAX_SAVED = 40;

type Turn =
  { role: "user"; content: string } | ({ role: "assistant" } & CoachReply);
type Brief =
  | { status: "loading"; steps: CoachStep[] }
  | { status: "done"; reply: CoachReply }
  | null;

const FAILED: CoachReply = {
  reply: "Không kết nối được AI Coach. Bạn thử lại sau ít phút nhé.",
  tool_trace: [],
  actions: [],
  fallback: true,
};

export default function AiCoachPage() {
  return (
    <Suspense>
      <CoachChat />
    </Suspense>
  );
}

/**
 * AI Coach: huấn luyện viên làm việc theo từng bước trên số liệu thật của người học (lộ trình, câu sai,
 * kho tri thức…). Khi đang chạy hiện từng bước Coach làm; trả lời kèm thẻ hành động (bài luyện, lộ trình).
 * Mở trang là có bản tin hôm nay; từ trang kết quả mở với ?attempt= để hỏi về đúng bài đó.
 * Hội thoại lưu trong trình duyệt theo từng tài khoản; "Cuộc trò chuyện mới" để xóa.
 */
function CoachChat() {
  const params = useSearchParams();
  const { user } = useAuth();
  const storageKey = user ? `lexgo.coach.${user.id}` : null;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [steps, setSteps] = useState<CoachStep[]>([]);
  const [goal, setGoal] = useState<CoachContext | null>(null);
  const [attemptId, setAttemptId] = useState<string | null>(
    params.get("attempt"),
  );
  const [brief, setBrief] = useState<Brief>(null);
  const lastTurnRef = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  const [briefOpen, setBriefOpen] = useState(false);

  useEffect(() => {
    apiFetch("/api/user-svc/exam-goals/1")
      .then((r) => (r.ok ? r.json() : null))
      .then((g) =>
        setGoal({
          target_score: parseInt(g?.targetScore ?? "", 10) || null,
          target_date: g?.targetDate ?? null,
        }),
      )
      .catch(() => setGoal({}));
  }, []);

  // Khôi phục hội thoại đã lưu của tài khoản này (chỉ một lần khi biết người dùng)
  if (storageKey && loadedKey !== storageKey) {
    setLoadedKey(storageKey);
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) setTurns(JSON.parse(saved) as Turn[]);
      setBriefOpen(
        localStorage.getItem(`lexgo.coach.briefOpen.${user?.id}`) === "1",
      );
    } catch {
      // trình duyệt chặn bộ nhớ → vẫn chat bình thường, chỉ không lưu
    }
  }

  useEffect(() => {
    if (!storageKey || loadedKey !== storageKey) return;
    try {
      if (turns.length)
        localStorage.setItem(
          storageKey,
          JSON.stringify(turns.slice(-MAX_SAVED)),
        );
      else localStorage.removeItem(storageKey);
    } catch {
      // bỏ qua
    }
  }, [turns, storageKey, loadedKey]);

  /** Gửi câu hỏi; `fresh` = hỏi lại câu cuối, bỏ qua câu trả lời đã lưu tạm ở server */
  const send = async (text: string, fresh = false) => {
    const q = text.trim();
    if (!q || pending) return;
    // Hỏi lại: bỏ câu trả lời cũ của câu hỏi cuối
    const base = fresh ? turns.slice(0, -2) : turns;
    const history: CoachMessage[] = [
      ...base.map((t) => ({
        role: t.role,
        content: t.role === "user" ? t.content : t.reply,
      })),
      { role: "user", content: q },
    ];
    setTurns([...base, { role: "user", content: q }]);
    setInput("");
    setSteps([]);
    setPending(true);
    try {
      const reply = await runCoach(
        {
          messages: history,
          context: { ...goal, attempt_id: attemptId },
          fresh,
        },
        setSteps,
      );
      setTurns((t) => [...t, { role: "assistant", ...reply }]);
    } catch {
      setTurns((t) => [...t, { role: "assistant", ...FAILED }]);
    } finally {
      setPending(false);
    }
  };

  // Mở từ nút "Vì sao là chủ đề này?" / "Hỏi Coach về bài này" → tự hỏi câu truyền qua ?q=
  const q = params.get("q");
  useEffect(() => {
    if (q && goal && !asked.current) {
      asked.current = true;
      send(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, goal]);

  // Bản tin hôm nay: chỉ chạy khi người học mở (nút "Bản tin"); đã có bản tin trong ngày thì dùng lại, không
  // chạy lại mỗi lần vào trang. Trạng thái mở / ẩn được nhớ theo tài khoản.
  const loadBrief = (force = false) => {
    if (!user) return;
    const cacheKey = `lexgo.coach.brief.${user.id}`;
    const seenKey = `lexgo.coach.seen.${user.id}`;
    const today = new Date().toDateString();
    let lastSeen: string | null = null;
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) ?? "null") as {
        date: string;
        reply: CoachReply;
      } | null;
      if (!force && cached?.date === today) {
        setBrief({ status: "done", reply: cached.reply });
        return;
      }
      lastSeen = localStorage.getItem(seenKey);
    } catch {
      // trình duyệt chặn bộ nhớ → vẫn chạy bình thường
    }
    setBrief({ status: "loading", steps: [] });
    runCoach({ brief: true, context: { ...goal, last_seen: lastSeen } }, (st) =>
      setBrief({ status: "loading", steps: st }),
    )
      .then((reply) => {
        setBrief({ status: "done", reply });
        try {
          if (!reply.fallback)
            localStorage.setItem(
              cacheKey,
              JSON.stringify({ date: today, reply }),
            );
          localStorage.setItem(seenKey, new Date().toISOString());
        } catch {
          // bỏ qua
        }
      })
      .catch(() => setBrief(null));
  };
  const toggleBrief = (open: boolean) => {
    setBriefOpen(open);
    try {
      localStorage.setItem(
        `lexgo.coach.briefOpen.${user?.id}`,
        open ? "1" : "0",
      );
    } catch {
      // bỏ qua
    }
  };
  useEffect(() => {
    if (!briefOpen || brief || !user || !goal) return;
    // Mở bản tin (hoặc vào trang khi bản tin đang để mở) → tải ở lượt sau, không setState ngay trong effect
    const t = setTimeout(() => loadBrief(), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [briefOpen, user, goal]);

  // Khung chat: chỉ vùng tin nhắn cuộn, ô nhập luôn ở đáy. Mở trang → nhảy thẳng tới tin mới nhất; tin mới
  // về thì bám đáy nếu người học đang ở cuối (đang kéo lên đọc tin cũ thì để yên).
  const scrollRef = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const onScroll = () => {
    const el = scrollRef.current;
    if (el)
      following.current =
        el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };
  const toBottom = (smooth: boolean) => {
    const el = scrollRef.current;
    if (el)
      el.scrollTo({
        top: el.scrollHeight,
        behavior: smooth ? "smooth" : "auto",
      });
  };
  const seen = useRef({ turns: -1, steps: 0 });
  useEffect(() => {
    const prev = seen.current;
    seen.current = {
      turns: loadedKey ? turns.length : -1,
      steps: steps.length,
    };
    if (!loadedKey) return;
    if (prev.turns === -1) {
      toBottom(false);
      return;
    }
    const answered =
      turns.length > prev.turns && turns.at(-1)?.role === "assistant";
    if (turns.length > prev.turns && !answered) following.current = true; // vừa gửi câu hỏi
    if (!following.current) return;
    if (answered) {
      // Đưa đầu câu trả lời lên đầu khung: câu trả lời dài không bị nhảy tới cuối
      lastTurnRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    } else if (turns.length !== prev.turns || steps.length !== prev.steps) {
      toBottom(true);
    }
  }, [turns, steps.length, loadedKey]);

  return (
    // Cao đúng phần màn hình dưới thanh trên (h-16); màn hình rộng: bản tin ở cột riêng bên phải
    <div className="flex h-[calc(100dvh-4rem)]">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Thanh tiêu đề cố định: nút bản tin / cuộc trò chuyện mới luôn trong tầm tay khi chat dài */}
        <div className="border-b">
          <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-3 sm:px-8">
            <div className="flex min-w-0 flex-1 flex-col">
              <h1 className="font-display text-xl leading-7 font-bold">
                AI Coach
              </h1>
              <p className="hidden truncate text-xs text-muted-foreground sm:block">
                Coach xem kết quả các bài bạn đã làm rồi mới trả lời.
              </p>
            </div>
            <Button
              size="sm"
              variant={briefOpen ? "secondary" : "outline"}
              aria-pressed={briefOpen}
              onClick={() => toggleBrief(!briefOpen)}
            >
              <Newspaper />
              <span className="hidden sm:inline">Bản tin hôm nay</span>
              <span className="sm:hidden">Bản tin</span>
            </Button>
            {turns.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  setTurns([]);
                  setAttemptId(null);
                }}
                aria-label="Cuộc trò chuyện mới"
              >
                <Plus />
                <span className="hidden sm:inline">Cuộc trò chuyện mới</span>
              </Button>
            )}
          </div>
        </div>

        {/* Màn hình hẹp: bản tin mở ngay dưới thanh tiêu đề (không nằm trong vùng chat) */}
        {briefOpen && (
          <BriefPanel
            brief={brief}
            onClose={() => toggleBrief(false)}
            onRefresh={() => loadBrief(true)}
            className="max-h-[45vh] overflow-y-auto border-b lg:hidden"
          />
        )}

        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="flex-1 overflow-y-auto"
        >
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 sm:px-8 sm:pt-6">
            {turns.map((t, i) =>
              t.role === "user" ? (
                <div
                  key={i}
                  className="self-end rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-primary-foreground"
                >
                  {t.content}
                </div>
              ) : (
                <AssistantTurn
                  key={i}
                  ref={i === turns.length - 1 ? lastTurnRef : undefined}
                  turn={t}
                  // Chỉ câu trả lời cuối mới hỏi lại được
                  onRetry={
                    i === turns.length - 1 &&
                    !pending &&
                    turns[i - 1]?.role === "user"
                      ? () =>
                          send(
                            (turns[i - 1] as { content: string }).content,
                            true,
                          )
                      : undefined
                  }
                />
              ),
            )}

            {turns.length === 0 && !pending && (
              <div className="flex flex-col items-start gap-4 rounded-xl bg-muted p-6">
                <span className="flex items-center gap-2 font-semibold">
                  <CraneIcon className="size-5 text-secondary" />
                  Bạn muốn hỏi gì?
                </span>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map((s) => (
                    <Button
                      key={s}
                      variant="outline"
                      size="sm"
                      onClick={() => send(s)}
                    >
                      {s}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {pending && (
              <div className="flex gap-3">
                <Avatar />
                <LiveSteps
                  steps={steps}
                  className="rounded-xl border bg-card p-4"
                />
              </div>
            )}
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 pt-2 pb-3 sm:px-8">
          <form
            className="flex items-end gap-2 rounded-2xl border bg-card p-2 shadow-(--shadow-card)"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
              rows={1}
              maxLength={500}
              placeholder="Ví dụ: Tôi nên ôn gì trong tuần này?"
              aria-label="Câu hỏi cho AI Coach"
              className="max-h-32 min-h-10 flex-1 resize-none bg-transparent px-3 py-2 text-sm outline-none"
            />
            <Button
              type="submit"
              size="icon"
              disabled={pending || !input.trim()}
              aria-label="Gửi"
            >
              <ArrowUp />
            </Button>
          </form>
          <p className="text-center text-xs text-muted-foreground">
            Số liệu là ước lượng từ bài làm của bạn, không phải điểm chính thức
            của ETS.
          </p>
        </div>
      </div>

      {briefOpen && (
        <BriefPanel
          brief={brief}
          onClose={() => toggleBrief(false)}
          onRefresh={() => loadBrief(true)}
          className="hidden w-80 shrink-0 overflow-y-auto border-l lg:flex xl:w-96"
        />
      )}
    </div>
  );
}

function Avatar() {
  return (
    <span className="mt-1 grid size-8 shrink-0 place-items-center rounded-full bg-muted">
      <CraneIcon className="size-4 text-secondary" />
    </span>
  );
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

/** Một bước Coach đã làm / đang làm: "Xem lộ trình · nhiệm vụ: Từ loại, đang 37% · 0.4s" */
function StepRow({ step }: { step: CoachStep }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      {step.running ? (
        <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
      ) : step.ok ? (
        <Check className="mt-0.5 size-4 shrink-0 text-success" />
      ) : (
        <X className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      )}
      <span className="min-w-0">
        <span className="font-semibold">
          {STEP_LABEL[step.tool] ?? step.tool}
        </span>
        {step.summary && (
          <span className="text-muted-foreground"> · {step.summary}</span>
        )}
        {!step.running && step.duration_ms > 0 && (
          <span className="text-xs text-muted-foreground tabular-nums">
            {" "}
            · {seconds(step.duration_ms)}
          </span>
        )}
      </span>
    </li>
  );
}

/** Các bước Coach đang làm, cập nhật mỗi lần thăm dò */
function LiveSteps({
  steps,
  idle = ["Đang đọc câu hỏi…", "Đang viết câu trả lời…"],
  className,
}: {
  steps: CoachStep[];
  /** Dòng chờ khi chưa có bước nào / khi đã xong các bước */
  idle?: [string, string];
  className?: string;
}) {
  const busy = steps.some((s) => s.running);
  return (
    <ol
      className={cn("flex flex-col gap-2", className)}
      aria-live="polite"
      aria-busy="true"
    >
      {steps.map((s, i) => (
        <StepRow key={i} step={s} />
      ))}
      {!busy && (
        <li className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {steps.length ? idle[1] : idle[0]}
        </li>
      )}
    </ol>
  );
}

/** "Đã tra cứu: Lộ trình · Câu sai gần đây" — bấm để xem lại từng bước */
function StepsSummary({ steps }: { steps: CoachStep[] }) {
  const [open, setOpen] = useState(false);
  const sources = [
    ...new Set(
      steps.filter((t) => t.ok).map((t) => TOOL_LABEL[t.tool] ?? t.tool),
    ),
  ];
  if (!sources.length) return null;
  const hasDetail = steps.some((s) => s.summary);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={!hasDetail}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1 self-start text-left text-xs text-muted-foreground enabled:cursor-pointer enabled:hover:text-foreground"
        aria-expanded={open}
      >
        Đã tra cứu: {sources.join(" · ")}
        {hasDetail && (
          <ChevronDown
            className={cn("size-3 transition-transform", open && "rotate-180")}
          />
        )}
      </button>
      {open && (
        <ol className="flex flex-col gap-1.5 border-l-2 pl-3">
          {steps.map((s, i) => (
            <StepRow key={i} step={s} />
          ))}
        </ol>
      )}
    </div>
  );
}

/** Thẻ hành động: bài luyện (vừa tạo / nhiệm vụ lộ trình) hoặc lộ trình vừa được lập lại */
function ActionCard({ action }: { action: CoachAction }) {
  const accept = () =>
    action.recommendation_id && acceptRecommendation(action.recommendation_id);
  if (action.type === "path_updated") {
    return (
      <div className="flex items-center gap-3 rounded-xl border bg-card p-4">
        <Route className="size-5 shrink-0 text-primary" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">Đang lập lại lộ trình</span>
          {action.meta?.note && (
            <span className="text-sm text-muted-foreground">
              {action.meta.note}
            </span>
          )}
        </div>
        <Button
          variant="outline"
          render={<Link href={action.href} />}
          nativeButton={false}
        >
          {action.label}
        </Button>
      </div>
    );
  }
  const m = action.meta;
  // Câu trả lời cũ (lưu trước khi có thẻ) không có meta → nút như trước
  if (!m?.n) {
    return (
      <Button
        render={<Link href={action.href} />}
        nativeButton={false}
        onClick={accept}
        className="self-start"
      >
        {action.label}
      </Button>
    );
  }
  const details = [
    m.difficulty && `Mức ${m.difficulty}`,
    m.minutes && `khoảng ${m.minutes} phút`,
  ].filter(Boolean);
  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card p-4">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2 font-semibold">
          {m.n} câu · {m.topic}
          {action.type === "open_practice" && (
            <Badge variant="secondary">Coach vừa tạo</Badge>
          )}
          {m.from_path && <Badge variant="outline">Nhiệm vụ lộ trình</Badge>}
        </span>
        {details.length > 0 && (
          <span className="text-sm text-muted-foreground">
            {details.join(" · ")}
          </span>
        )}
      </div>
      <Button
        render={<Link href={action.href} />}
        nativeButton={false}
        onClick={accept}
      >
        Bắt đầu
      </Button>
    </div>
  );
}

function ReplyBody({ turn }: { turn: CoachReply }) {
  return (
    <>
      {turn.fallback && (
        <Badge variant="outline" className="self-start">
          Gợi ý tự động từ số liệu
        </Badge>
      )}
      <div className="rich-text text-[15px]">
        <ReactMarkdown>{turn.reply}</ReactMarkdown>
      </div>
      {turn.actions.map((a) => (
        <ActionCard key={a.href} action={a} />
      ))}
    </>
  );
}

function AssistantTurn({
  turn,
  onRetry,
  ref,
}: {
  turn: { role: "assistant" } & CoachReply;
  onRetry?: () => void;
  ref?: React.Ref<HTMLDivElement>;
}) {
  return (
    <div ref={ref} className="flex scroll-mt-20 gap-3">
      <Avatar />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <StepsSummary steps={turn.tool_trace} />
        <ReplyBody turn={turn} />
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex cursor-pointer items-center gap-1 self-start text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3" />
            Hỏi lại
          </button>
        )}
      </div>
    </div>
  );
}

function BriefPanel({
  brief,
  onClose,
  onRefresh,
  className,
}: {
  brief: Brief;
  onClose: () => void;
  onRefresh: () => void;
  className?: string;
}) {
  return (
    <aside
      className={cn("flex flex-col gap-3 bg-card p-5", className)}
      aria-label="Bản tin hôm nay"
    >
      <div className="flex items-center gap-2">
        <Circle className="size-2 fill-secondary text-secondary" />
        <span className="flex-1 text-sm font-semibold text-muted-foreground">
          Bản tin hôm nay
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={brief?.status === "loading"}
          onClick={onRefresh}
          aria-label="Làm mới bản tin"
          title="Làm mới (sau khi làm thêm bài)"
        >
          <RotateCcw />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onClose}
          aria-label="Ẩn bản tin"
        >
          <X />
        </Button>
      </div>
      {brief ? (
        <BriefBody brief={brief} />
      ) : (
        <p className="text-sm text-muted-foreground">
          Chưa tải được bản tin. Bấm làm mới để thử lại.
        </p>
      )}
    </aside>
  );
}

/** Bản tin hôm nay: Coach tự xem lộ trình, bài mới làm, điểm dự đoán */
function BriefBody({ brief }: { brief: NonNullable<Brief> }) {
  if (brief.status === "loading") {
    return (
      <LiveSteps
        steps={brief.steps}
        idle={["Coach đang xem việc học của bạn…", "Đang viết bản tin…"]}
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <ReplyBody turn={brief.reply} />
      <StepsSummary steps={brief.reply.tool_trace} />
    </div>
  );
}
