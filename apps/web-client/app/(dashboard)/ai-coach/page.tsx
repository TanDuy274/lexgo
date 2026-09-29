"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import { ArrowUp, Loader2, Plus, RotateCcw } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  TOOL_LABEL,
  acceptRecommendation,
  askCoach,
  type CoachMessage,
  type CoachReply,
} from "@/lib/coach-api";
import { CraneIcon } from "@/components/lexgo/crane-icon";
import { PageHeader } from "@/components/lexgo/page-header";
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

type Turn = { role: "user"; content: string } | ({ role: "assistant" } & CoachReply);

export default function AiCoachPage() {
  return (
    <Suspense>
      <CoachChat />
    </Suspense>
  );
}

/**
 * AI Coach: hỏi đáp dựa trên số liệu thật của người học (mức thành thạo, lỗi, bài đã làm, kho tri thức),
 * trả lời kèm nguồn đã xem và nút mở bài luyện. Hội thoại lưu trong trình duyệt theo từng tài khoản
 * (chuyển trang không mất); "Cuộc trò chuyện mới" để xóa.
 */
function CoachChat() {
  const params = useSearchParams();
  const { user } = useAuth();
  const storageKey = user ? `lexgo.coach.${user.id}` : null;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [goal, setGoal] = useState<{ target_score?: number | null; target_date?: string | null }>({});
  const endRef = useRef<HTMLDivElement>(null);
  const asked = useRef(false);

  useEffect(() => {
    apiFetch("/api/user-svc/exam-goals/1")
      .then((r) => (r.ok ? r.json() : null))
      .then((g) =>
        setGoal({
          target_score: parseInt(g?.targetScore ?? "", 10) || null,
          target_date: g?.targetDate ?? null,
        }),
      )
      .catch(() => {});
  }, []);

  // Khôi phục hội thoại đã lưu của tài khoản này (chỉ một lần khi biết người dùng)
  if (storageKey && loadedKey !== storageKey) {
    setLoadedKey(storageKey);
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) setTurns(JSON.parse(saved) as Turn[]);
    } catch {
      // trình duyệt chặn bộ nhớ → vẫn chat bình thường, chỉ không lưu
    }
  }

  useEffect(() => {
    if (!storageKey || loadedKey !== storageKey) return;
    try {
      if (turns.length) localStorage.setItem(storageKey, JSON.stringify(turns.slice(-MAX_SAVED)));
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
      ...base.map((t) => ({ role: t.role, content: t.role === "user" ? t.content : t.reply })),
      { role: "user", content: q },
    ];
    setTurns([...base, { role: "user", content: q }]);
    setInput("");
    setPending(true);
    try {
      const reply = await askCoach(history, goal, fresh);
      setTurns((t) => [...t, { role: "assistant", ...reply }]);
    } catch {
      setTurns((t) => [
        ...t,
        {
          role: "assistant",
          reply: "Không kết nối được AI Coach. Bạn thử lại sau ít phút nhé.",
          tool_trace: [],
          actions: [],
          fallback: true,
        },
      ]);
    } finally {
      setPending(false);
    }
  };

  // Mở từ nút "Vì sao là chủ đề này?" → tự hỏi câu được truyền qua ?q=
  useEffect(() => {
    const q = params.get("q");
    if (q && !asked.current) {
      asked.current = true;
      send(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, pending]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 sm:p-8">
      <PageHeader
        title="AI Coach"
        description="Hỏi về việc học của bạn; Coach trả lời dựa trên kết quả các bài bạn đã làm."
        action={
          turns.length > 0 && (
            <Button variant="outline" disabled={pending} onClick={() => setTurns([])}>
              <Plus />
              Cuộc trò chuyện mới
            </Button>
          )
        }
      />

      <div className="flex min-h-[40vh] flex-col gap-5">
        {turns.length === 0 && !pending && (
          <div className="flex flex-col items-start gap-4 rounded-xl bg-muted p-6">
            <span className="flex items-center gap-2 font-semibold">
              <CraneIcon className="size-5 text-secondary" />
              Bạn muốn hỏi gì?
            </span>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <Button key={s} variant="outline" size="sm" onClick={() => send(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        )}

        {turns.map((t, i) =>
          t.role === "user" ? (
            <div key={i} className="self-end rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-primary-foreground">
              {t.content}
            </div>
          ) : (
            <AssistantTurn
              key={i}
              turn={t}
              // Chỉ câu trả lời cuối mới hỏi lại được
              onRetry={
                i === turns.length - 1 && !pending && turns[i - 1]?.role === "user"
                  ? () => send((turns[i - 1] as { content: string }).content, true)
                  : undefined
              }
            />
          ),
        )}

        {pending && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground" aria-busy="true">
            <Loader2 className="size-4 animate-spin" />
            Coach đang xem số liệu của bạn…
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        className="sticky bottom-4 flex items-end gap-2 rounded-2xl border bg-card p-2 shadow-(--shadow-card)"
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
        <Button type="submit" size="icon" disabled={pending || !input.trim()} aria-label="Gửi">
          <ArrowUp />
        </Button>
      </form>
      <p className="-mt-3 text-center text-xs text-muted-foreground">
        Số liệu là ước lượng từ bài làm của bạn, không phải điểm chính thức của ETS.
      </p>
    </div>
  );
}

function AssistantTurn({
  turn,
  onRetry,
}: {
  turn: { role: "assistant" } & CoachReply;
  onRetry?: () => void;
}) {
  const sources = [...new Set(turn.tool_trace.filter((t) => t.ok).map((t) => TOOL_LABEL[t.tool] ?? t.tool))];
  return (
    <div className="flex gap-3">
      <span className="mt-1 grid size-8 shrink-0 place-items-center rounded-full bg-muted">
        <CraneIcon className="size-4 text-secondary" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {turn.fallback && (
          <Badge variant="outline" className="self-start">
            Gợi ý tự động từ số liệu
          </Badge>
        )}
        <div className="rich-text text-[15px]">
          <ReactMarkdown>{turn.reply}</ReactMarkdown>
        </div>
        {turn.actions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {turn.actions.map((a) => (
              <Button
                key={a.href}
                render={<Link href={a.href} />}
                nativeButton={false}
                onClick={() => a.recommendation_id && acceptRecommendation(a.recommendation_id)}
              >
                {a.label}
              </Button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          {sources.length > 0 && <span>Đã xem: {sources.join(" · ")}</span>}
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className={cn("inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-foreground")}
            >
              <RotateCcw className="size-3" />
              Hỏi lại
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
