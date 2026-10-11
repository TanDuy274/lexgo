"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import {
  ArrowUp,
  Check,
  ChevronDown,
  Circle,
  History,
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
  deleteConversation,
  getConversation,
  getTodayBrief,
  importConversation,
  listConversations,
  renameConversation,
  runCoach,
  type CoachAction,
  type CoachContext,
  type CoachReply,
  type CoachStep,
  type ConversationSummary,
  type StoredMessage,
} from "@/lib/coach-api";
import { CraneIcon } from "@/components/lexgo/crane-icon";
import { ConversationList } from "@/components/coach/ConversationList";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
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
/** Hội thoại cũ (trước khi lưu server) nằm ở localStorage dưới khóa này; lần đầu mở trang thì chuyển lên server */
const legacyKey = (userId: string) => `lexgo.coach.${userId}`;
/** Server nhận tối đa bấy nhiêu lượt khi chuyển hội thoại cũ */
const MAX_IMPORT = 40;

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

const toTurn = (m: StoredMessage): Turn =>
  m.role === "user" || !m.reply
    ? m.role === "user"
      ? { role: "user", content: m.content }
      : { role: "assistant", reply: m.content, tool_trace: [], actions: [], fallback: false }
    : { role: "assistant", ...m.reply };

/**
 * AI Coach: huấn luyện viên làm việc theo từng bước trên số liệu thật của người học (lộ trình, câu sai,
 * kho tri thức…). Khi đang chạy hiện từng bước Coach làm; trả lời kèm thẻ hành động (bài luyện, lộ trình).
 * Hội thoại lưu phía server (ai-svc): danh sách cuộc trò chuyện, mở lại ở máy khác; `?c=<id>` mở đúng một cuộc.
 * Từ trang kết quả mở với ?attempt= (và ?q=) để hỏi về đúng bài đó → thành một cuộc mới.
 */
function CoachChat() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[] | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(params.get("c"));
  /** Đã tải xong cuộc đang mở (để cuộn xuống tin mới nhất một lần) */
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [steps, setSteps] = useState<CoachStep[]>([]);
  const [goal, setGoal] = useState<CoachContext | null>(null);
  const [attemptId, setAttemptId] = useState<string | null>(
    params.get("attempt"),
  );
  const [brief, setBrief] = useState<Brief>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [saveError, setSaveError] = useState(false);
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

  /** Ghi id cuộc đang mở lên URL (giữ khi tải lại / gửi link), bỏ ?q= ?attempt= đã dùng */
  const showConversation = useCallback(
    (id: string | null) => {
      setCurrentId(id);
      router.replace(id ? `${pathname}?c=${id}` : pathname, { scroll: false });
    },
    [router, pathname],
  );

  const refreshList = useCallback(
    () =>
      listConversations()
        .then(setConversations)
        .catch(() => setConversations((c) => c ?? [])),
    [],
  );

  // Lần đầu (biết người dùng): tải danh sách; chưa có cuộc nào mà trình duyệt còn hội thoại cũ → chuyển lên
  // server rồi xoá bản trong trình duyệt. Không có ?c= / ?q= thì mở cuộc gần nhất (như trước: mở trang là thấy
  // hội thoại đang dở).
  const started = useRef(false);
  useEffect(() => {
    if (!user || started.current) return;
    started.current = true;
    (async () => {
      let list: ConversationSummary[] = [];
      try {
        list = await listConversations();
        const raw = list.length ? null : localStorage.getItem(legacyKey(user.id));
        const old = raw ? (JSON.parse(raw) as Turn[]) : [];
        if (old.length) {
          await importConversation(
            old.slice(-MAX_IMPORT).map((t) =>
              t.role === "user"
                ? { role: "user" as const, content: t.content }
                : { role: "assistant" as const, content: t.reply, reply: t },
            ),
          );
          localStorage.removeItem(legacyKey(user.id));
          list = await listConversations();
        }
      } catch {
        // server lỗi → vẫn chat được (tin mới không lưu), hoặc localStorage bị chặn
      }
      setConversations(list);
      if (!params.get("c") && !params.get("q") && !params.get("attempt") && list[0]) {
        showConversation(list[0].id);
      }
      setBriefOpen(localStorage.getItem(`lexgo.coach.briefOpen.${user.id}`) === "1");
    })();
  }, [user, params, showConversation]);

  // Mở một cuộc: tải các tin đã lưu (đang chạy một lượt thì để yên, tin mới tự thêm vào)
  useEffect(() => {
    if (!currentId || loadedKey === currentId || pending) return;
    let alive = true;
    getConversation(currentId)
      .then((c) => {
        if (!alive) return;
        setTurns(c.messages.map(toTurn));
        setAttemptId(c.attempt_id ?? null);
        setLoadedKey(c.id);
      })
      .catch(() => {
        if (!alive) return;
        // Cuộc đã xoá / không phải của mình → về cuộc mới
        setTurns([]);
        setLoadedKey(null);
        showConversation(null);
      });
    return () => {
      alive = false;
    };
  }, [currentId, loadedKey, pending, showConversation]);

  const newConversation = () => {
    setTurns([]);
    setAttemptId(null);
    setLoadedKey("new");
    setSaveError(false);
    showConversation(null);
    setHistoryOpen(false);
  };

  /** Gửi câu hỏi; `fresh` = hỏi lại câu cuối (server thay câu trả lời cuối của cuộc) */
  const send = async (text: string, fresh = false) => {
    const q = text.trim();
    if (!q || pending) return;
    const base = fresh ? turns.slice(0, -2) : turns;
    setTurns([...base, { role: "user", content: q }]);
    setInput("");
    setSteps([]);
    setPending(true);
    try {
      const reply = await runCoach(
        {
          messages: [{ role: "user", content: q }],
          context: { ...goal, attempt_id: attemptId },
          fresh,
          conversation_id: currentId,
        },
        setSteps,
        (id) => {
          if (id !== currentId) {
            setLoadedKey(id); // cuộc vừa tạo: tin đã có sẵn trên màn hình, không tải lại
            showConversation(id);
          }
          refreshList();
        },
      );
      setTurns((t) => [...t, { role: "assistant", ...reply }]);
      setSaveError(false);
    } catch {
      setTurns((t) => [...t, { role: "assistant", ...FAILED }]);
      setSaveError(true);
    } finally {
      setPending(false);
      refreshList();
    }
  };

  // Mở từ nút "Vì sao là chủ đề này?" / "Hỏi Coach về bài này" → tự hỏi câu truyền qua ?q= (cuộc mới)
  const q = params.get("q");
  useEffect(() => {
    if (q && goal && user && !asked.current) {
      asked.current = true;
      setLoadedKey("new");
      send(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, goal, user]);

  // Bản tin hôm nay: lưu phía server theo ngày (máy nào mở trước thì máy sau dùng lại, không gọi LLM lại);
  // "kể từ lần trước" server tự lấy từ bản tin hôm trước. Trạng thái mở / ẩn nhớ trong trình duyệt.
  const loadBrief = async (force = false) => {
    if (!user) return;
    setBrief({ status: "loading", steps: [] });
    try {
      const saved = force ? null : await getTodayBrief().catch(() => null);
      if (saved) {
        setBrief({ status: "done", reply: saved });
        return;
      }
      const reply = await runCoach({ brief: true, fresh: force, context: { ...goal } }, (st) =>
        setBrief({ status: "loading", steps: st }),
      );
      setBrief({ status: "done", reply });
    } catch {
      setBrief(null);
    }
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

  const list = (
    <ConversationList
      items={conversations}
      activeId={currentId}
      disabled={pending}
      onOpen={(id) => {
        setHistoryOpen(false);
        if (id !== currentId) {
          setLoadedKey(null);
          showConversation(id);
        }
      }}
      onNew={newConversation}
      onRename={(id, title) => {
        setConversations((cs) => cs?.map((c) => (c.id === id ? { ...c, title } : c)) ?? cs);
        renameConversation(id, title).catch(() => refreshList());
      }}
      onDelete={(id) => {
        setConversations((cs) => cs?.filter((c) => c.id !== id) ?? cs);
        deleteConversation(id)
          .catch(() => {})
          .finally(() => refreshList());
        if (id === currentId) newConversation();
      }}
      className="h-full"
    />
  );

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
      <aside className="hidden w-64 shrink-0 flex-col border-r p-3 lg:flex" aria-label="Các cuộc trò chuyện">
        {list}
      </aside>
      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent side="left" className="w-80 p-4">
          <SheetHeader className="p-0">
            <SheetTitle>Cuộc trò chuyện</SheetTitle>
          </SheetHeader>
          {list}
        </SheetContent>
      </Sheet>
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
            <Button
              size="sm"
              variant="outline"
              className="lg:hidden"
              onClick={() => setHistoryOpen(true)}
              aria-label="Các cuộc trò chuyện"
            >
              <History />
            </Button>
            {turns.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={newConversation}
                aria-label="Cuộc trò chuyện mới"
                className="lg:hidden"
              >
                <Plus />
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
            {saveError
              ? "Chưa lưu được câu trả lời vừa rồi (AI Coach tạm lỗi). Bạn thử hỏi lại sau ít phút."
              : "Số liệu là ước lượng từ bài làm của bạn, không phải điểm chính thức của ETS."}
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
