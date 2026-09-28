"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { vi } from "date-fns/locale";
import {
  CheckCircle2,
  ChevronDown,
  CircleDot,
  History,
  Lock,
  Map as MapIcon,
  RefreshCw,
} from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api";
import {
  getMastery,
  getPrediction,
  type Mastery,
  type Prediction,
} from "@/lib/analytics-api";
import {
  completeTask,
  getCurrentPath,
  MAX_TASK_ATTEMPTS,
  requestReplan,
  type Difficulty,
  type LearningPath,
  type PathModule,
  type PathTask,
} from "@/lib/learning-path-api";
import { partLabel, targetedPracticeHref } from "@/lib/toeic";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, RowsSkeleton } from "@/components/lexgo/empty-state";
import { PageHeader } from "@/components/lexgo/page-header";
import { ScoreTrack } from "@/components/lexgo/score-track";
import type { Loadable } from "@/components/dashboard/dashboard-cards";

type ExamGoal = {
  id?: string;
  targetScore?: string | null;
  targetDate?: string | null;
  dailyMinutes?: number | string | null;
};

type Attempt = {
  id: string;
  testId: string;
  mode: "exam" | "practice";
  scope: string | null;
  submittedAt: string | null;
  status: string;
  scores?: { total?: number } | null;
};

const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: "Dễ",
  medium: "Vừa",
  hard: "Khó",
};

const TASK_LABEL: Record<PathTask["taskType"], string> = {
  targeted_practice: "Luyện theo chủ đề",
  mini_test: "Mini Test",
  full_test: "Full Test",
  vocab_practice: "Ôn từ vựng",
  lesson: "Bài học",
};

/** Poll C8 sau khi yêu cầu lập lại lộ trình: mỗi 2 giây, tối đa 15 lần (hợp đồng C6). */
const POLL_MS = 2000;
const POLL_TRIES = 15;

/**
 * Lộ trình học thích ứng (docs/ke_hoach_hoan_thien_truoc_demo.md §3): chặng và task do thuật toán chọn
 * từ mức thành thạo; mỗi task có mục tiêu mastery, tự hoàn thành khi đạt; lộ trình tự lập lại khi xong chặng.
 */
export default function JourneyPage() {
  const [path, setPath] = useState<Loadable<LearningPath>>(undefined);
  const [pathError, setPathError] = useState(false);
  const [goal, setGoal] = useState<Loadable<ExamGoal>>(undefined);
  const [mastery, setMastery] = useState<Loadable<Mastery>>(undefined);
  const [prediction, setPrediction] = useState<Loadable<Prediction>>(undefined);
  const [attempts, setAttempts] = useState<Loadable<Attempt[]>>(undefined);
  const [replan, setReplan] = useState<{
    state: "idle" | "pending" | "error";
    message?: string;
  }>({
    state: "idle",
  });
  const polling = useRef(false);

  const loadPath = useCallback(
    () =>
      getCurrentPath()
        .then((p) => {
          setPath(p);
          setPathError(false);
          return p;
        })
        .catch(() => {
          setPath(null);
          setPathError(true);
          return null;
        }),
    [],
  );

  useEffect(() => {
    loadPath();
    getMastery()
      .then(setMastery)
      .catch(() => setMastery(null));
    apiFetch("/api/practice-svc/attempts")
      .then((r) => (r.ok ? r.json() : null))
      .then((list: Attempt[] | null) => setAttempts(list))
      .catch(() => setAttempts(null));
    apiFetch("/api/user-svc/exam-goals/1")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((g: ExamGoal | null) => {
        setGoal(g);
        const target = parseInt(g?.targetScore ?? "", 10) || null;
        return getPrediction(target);
      })
      .then((p) => setPrediction(p.n_answers > 0 ? p : null))
      .catch(() => setPrediction(null));
    return () => {
      polling.current = false;
    };
  }, [loadPath]);

  const targetScore = parseInt(goal?.targetScore ?? "", 10) || null;

  const onReplan = async () => {
    if (!goal?.id || !targetScore) return;
    setReplan({ state: "pending" });
    const before = path?.id ?? null;
    try {
      await requestReplan({
        goal_id: goal.id,
        target_score: targetScore,
        target_date: goal.targetDate ?? null,
        daily_minutes:
          goal.dailyMinutes != null ? Number(goal.dailyMinutes) || null : null,
      });
    } catch (e) {
      const message =
        e instanceof ApiError && e.status === 429
          ? "Lộ trình vừa được cập nhật, thử lại sau ít phút."
          : "Chưa cập nhật được lộ trình, thử lại sau.";
      setReplan({ state: "error", message });
      return;
    }
    // Lộ trình mới do ai-svc dựng nền → chờ tới khi id của lộ trình hiện tại đổi
    polling.current = true;
    for (let i = 0; i < POLL_TRIES && polling.current; i++) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      const p = await loadPath();
      if (p && p.id !== before) {
        setReplan({ state: "idle" });
        return;
      }
    }
    polling.current = false;
    setReplan({
      state: "error",
      message:
        "Lộ trình mới đang được dựng lâu hơn dự kiến. Tải lại trang sau ít phút.",
    });
  };

  const canReplan = !!goal?.id && !!targetScore;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 sm:p-8">
      <PageHeader
        title="Lộ trình học"
        description="Chặng và mục tiêu do hệ thống chọn từ mức thành thạo của bạn, tự cập nhật khi bạn tiến bộ."
        action={
          path ? (
            <Button
              variant="outline"
              onClick={onReplan}
              disabled={!canReplan || replan.state === "pending"}
            >
              <RefreshCw
                className={cn(replan.state === "pending" && "animate-spin")}
              />
              {replan.state === "pending"
                ? "Đang cập nhật…"
                : "Cập nhật lộ trình"}
            </Button>
          ) : undefined
        }
      />

      {replan.state === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {replan.message}
        </p>
      )}

      <GoalCard
        goal={goal}
        targetScore={targetScore}
        prediction={prediction}
        path={path}
      />

      {path === undefined ? (
        <Card>
          <CardContent>
            <RowsSkeleton rows={4} />
          </CardContent>
        </Card>
      ) : path === null ? (
        <Card>
          <CardContent>
            {pathError ? (
              <EmptyState
                icon={MapIcon}
                message="Chưa tải được lộ trình. Thử tải lại trang sau ít phút."
              />
            ) : !targetScore ? (
              <EmptyState
                icon={MapIcon}
                message="Đặt mục tiêu điểm để hệ thống dựng lộ trình theo năng lực hiện tại của bạn."
                action={
                  <Button
                    render={<Link href="/goal-setting" />}
                    nativeButton={false}
                  >
                    Đặt mục tiêu
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={MapIcon}
                message="Bạn chưa có lộ trình. Hệ thống sẽ chọn chặng từ những phần bạn đang yếu nhất."
                action={
                  <Button
                    onClick={onReplan}
                    disabled={!canReplan || replan.state === "pending"}
                  >
                    {replan.state === "pending"
                      ? "Đang dựng lộ trình…"
                      : "Dựng lộ trình"}
                  </Button>
                }
              />
            )}
          </CardContent>
        </Card>
      ) : (
        <section className="flex flex-col gap-3" aria-label="Các chặng">
          {path.modules.map((m, i) => (
            <ModuleCard
              key={m.id}
              index={i + 1}
              module={m}
              mastery={mastery}
              onTaskDone={loadPath}
            />
          ))}
        </section>
      )}

      <RecentAttempts data={attempts} />
    </div>
  );
}

// ---------- Mục tiêu ----------

function weeksUntil(date: Date | null) {
  if (!date) return null;
  const w = Math.ceil((date.getTime() - Date.now()) / (7 * 86_400_000));
  return Number.isFinite(w) ? w : null;
}

function GoalCard({
  goal,
  targetScore,
  prediction,
  path,
}: {
  goal: Loadable<ExamGoal>;
  targetScore: number | null;
  prediction: Loadable<Prediction>;
  path: Loadable<LearningPath>;
}) {
  if (goal === undefined) {
    return (
      <Card>
        <CardContent
          className="flex flex-col gap-3"
          aria-busy="true"
          aria-label="Đang tải"
        >
          <Skeleton className="h-5 w-64" />
          <Skeleton className="h-3 w-full" />
        </CardContent>
      </Card>
    );
  }
  if (!targetScore) return null;
  const date = goal?.targetDate ? new Date(goal.targetDate) : null;
  const weeksLeft = weeksUntil(date);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm">
          Mục tiêu <b className="text-base">{targetScore}</b>
          {date && (
            <>
              {" "}
              · thi {format(date, "dd/MM/yyyy")}
              {weeksLeft != null && weeksLeft > 0 && ` (còn ${weeksLeft} tuần)`}
            </>
          )}
          {prediction?.total && (
            <>
              {" "}
              · dự đoán hiện tại <b>{prediction.total.point}</b>
            </>
          )}
        </p>
        <ScoreTrack current={prediction?.total?.point} target={targetScore} />
        {path && (
          <p className="text-xs text-muted-foreground">
            Lộ trình cập nhật lúc{" "}
            {format(new Date(path.createdAt), "HH:mm dd/MM", { locale: vi })}
            {path.planReason ? (
              <>
                {" "}
                vì:{" "}
                <span className="font-semibold text-foreground">
                  {path.planReason}
                </span>
              </>
            ) : null}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

// ---------- Chặng ----------

const MODULE_STATUS = {
  completed: { label: "Xong", icon: CheckCircle2, className: "text-success" },
  in_progress: {
    label: "Đang học",
    icon: CircleDot,
    className: "text-primary",
  },
  locked: { label: "Chưa mở", icon: Lock, className: "text-muted-foreground" },
} as const;

function ModuleCard({
  index,
  module: m,
  mastery,
  onTaskDone,
}: {
  index: number;
  module: PathModule;
  mastery: Loadable<Mastery>;
  onTaskDone: () => void;
}) {
  const [open, setOpen] = useState(m.status === "in_progress");
  const done = m.tasks.filter((t) => t.status === "completed").length;
  const status = MODULE_STATUS[m.status];
  const locked = m.status === "locked";
  const Icon = status.icon;

  return (
    <Card className={cn(locked && "bg-muted/40 shadow-none")}>
      <CardHeader>
        <CardTitle className="flex items-start gap-3 text-base font-bold">
          <Icon
            className={cn("mt-0.5 size-5 shrink-0", status.className)}
            aria-hidden
          />
          <span className="min-w-0">
            <span className="text-muted-foreground">Chặng {index} · </span>
            {/* Lộ trình cũ do LLM đặt tên thường tự thêm "Chặng 1:" */}
            {m.title.normalize("NFC").replace(/^\s*chặng\s*\d+\s*[:.\-–]\s*/iu, "")}
          </span>
        </CardTitle>
        <CardAction className="flex items-center gap-2">
          <Badge variant={m.status === "in_progress" ? "default" : "outline"}>
            {status.label}
            {!locked && ` · ${done}/${m.tasks.length}`}
          </Badge>
          {!locked && (
            <Button
              variant="ghost"
              size="icon"
              aria-expanded={open}
              aria-label={open ? "Thu gọn chặng" : "Mở chặng"}
              onClick={() => setOpen((o) => !o)}
            >
              <ChevronDown
                className={cn("transition-transform", open && "rotate-180")}
              />
            </Button>
          )}
        </CardAction>
      </CardHeader>
      {open && !locked && (
        <CardContent className="flex flex-col gap-4">
          {m.description && (
            <p className="text-sm text-muted-foreground">{m.description}</p>
          )}
          {m.tasks.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Chặng này chưa có nhiệm vụ. Bấm &quot;Cập nhật lộ trình&quot; để
              hệ thống dựng lại từ năng lực hiện tại.
            </p>
          ) : (
            <ul className="flex flex-col divide-y rounded-lg border">
              {m.tasks.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  active={m.status === "in_progress"}
                  current={currentMastery(mastery, t)}
                  onDone={onTaskDone}
                />
              ))}
            </ul>
          )}
        </CardContent>
      )}
    </Card>
  );
}

/** "Hiện tại" của task lấy từ /me/mastery theo (dimensionType, dimensionId), không nằm trong C8. */
function currentMastery(
  mastery: Loadable<Mastery>,
  t: PathTask,
): number | null {
  if (!mastery || t.dimensionId == null) return null;
  const list =
    t.dimensionType === "part" ? mastery.parts : mastery.grammar_topics;
  return (
    list.find((d) => d.dimension_id === t.dimensionId)?.mastery_pct ?? null
  );
}

// ---------- Task ----------

function TaskRow({
  task: t,
  active,
  current,
  onDone,
}: {
  task: PathTask;
  active: boolean;
  current: number | null;
  onDone: () => void;
}) {
  const completed = t.status === "completed";
  const targeted = t.taskType === "targeted_practice" && t.dimensionId != null;
  const name = targeted
    ? t.dimensionType === "part"
      ? partLabel(t.dimensionId!)
      : (t.dimensionName ?? "")
    : TASK_LABEL[t.taskType];

  return (
    <li className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          {completed ? (
            <CheckCircle2
              className="mt-0.5 size-4 shrink-0 text-success"
              aria-label="Đã xong"
            />
          ) : (
            <span className="mt-1 size-3 shrink-0 rounded-full border-2 border-muted-foreground/50" />
          )}
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-semibold text-pretty">
              {name}
              {targeted && t.difficulty && (
                <span className="font-normal text-muted-foreground">
                  {" "}
                  · mức {DIFFICULTY_LABEL[t.difficulty]}
                </span>
              )}
            </span>
            <span className="text-xs text-muted-foreground">
              {taskMeta(t, completed)}
            </span>
          </div>
        </div>
        {!completed && active && (
          <TaskAction task={t} targeted={targeted} onDone={onDone} />
        )}
      </div>
      {targeted &&
        !completed &&
        t.baselineMasteryPct != null &&
        t.targetMasteryPct != null && (
          <MasteryProgress
            baseline={t.baselineMasteryPct}
            current={current}
            target={t.targetMasteryPct}
          />
        )}
    </li>
  );
}

function taskMeta(t: PathTask, completed: boolean) {
  const pct = (v: number) => `${Math.round(v)}%`;
  if (t.taskType !== "targeted_practice") {
    return t.estimatedDurationMinutes
      ? `Khoảng ${t.estimatedDurationMinutes} phút`
      : "";
  }
  if (completed && t.baselineMasteryPct != null && t.scoreAchieved != null) {
    const reached =
      t.targetMasteryPct != null && t.scoreAchieved >= t.targetMasteryPct;
    return `${pct(t.baselineMasteryPct)} → ${pct(t.scoreAchieved)} · ${
      reached
        ? `đạt mục tiêu ${pct(t.targetMasteryPct!)}`
        : `đã luyện đủ ${MAX_TASK_ATTEMPTS} lượt`
    }`;
  }
  return `Lượt ${t.attemptsCount ?? 0}/${MAX_TASK_ATTEMPTS} · đạt ${
    t.targetMasteryPct != null ? pct(t.targetMasteryPct) : "mục tiêu"
  } là xong`;
}

function TaskAction({
  task: t,
  targeted,
  onDone,
}: {
  task: PathTask;
  targeted: boolean;
  onDone: () => void;
}) {
  const [saving, setSaving] = useState(false);
  if (targeted) {
    const n = t.nQuestions ?? 10;
    return (
      <Button
        size="sm"
        render={
          <Link
            href={targetedPracticeHref({
              type: t.dimensionType === "grammar_topic" ? "grammar" : "part",
              id: t.dimensionId!,
              name: t.dimensionName ?? "",
              n,
              difficulty: t.difficulty ?? undefined,
            })}
          />
        }
        nativeButton={false}
      >
        Luyện {n} câu
      </Button>
    );
  }
  if (
    (t.taskType === "mini_test" || t.taskType === "full_test") &&
    t.referenceId
  ) {
    return (
      <Button
        size="sm"
        render={<Link href={`/exam/${t.referenceId}`} />}
        nativeButton={false}
      >
        Làm bài
      </Button>
    );
  }
  // Ôn từ vựng / bài học: không đo được bằng bài làm → người học tự đánh dấu (C7)
  return (
    <div className="flex items-center gap-2">
      {t.taskType === "vocab_practice" && (
        <Button
          size="sm"
          variant="ghost"
          render={<Link href="/library/vocab" />}
          nativeButton={false}
        >
          Mở từ vựng
        </Button>
      )}
      <Button
        size="sm"
        variant="outline"
        disabled={saving}
        onClick={() => {
          setSaving(true);
          completeTask(t.id)
            .then(onDone)
            .catch(() => setSaving(false));
        }}
      >
        Đánh dấu đã xong
      </Button>
    </div>
  );
}

/** Thanh 0–100%: phần đặc = mức hiện tại, vạch mờ = lúc lập lộ trình, vạch đậm = mục tiêu. */
function MasteryProgress({
  baseline,
  current,
  target,
}: {
  baseline: number;
  current: number | null;
  target: number;
}) {
  const clamp = (v: number) => Math.min(100, Math.max(0, v));
  const now = current ?? baseline;
  const pct = (v: number) => `${Math.round(v)}%`;
  return (
    <div className="flex flex-col gap-1.5 pl-6">
      <div
        className="relative h-2.5 rounded-full bg-muted"
        role="img"
        aria-label={`Ban đầu ${pct(baseline)}, hiện tại ${pct(now)}, mục tiêu ${pct(target)}`}
      >
        <div
          className={cn(
            "absolute inset-y-0 left-0 rounded-full",
            now >= target ? "bg-success" : "bg-primary",
          )}
          style={{ width: `${clamp(now)}%` }}
        />
        <span
          className="absolute -top-1 h-4.5 w-0.5 -translate-x-1/2 rounded-sm bg-muted-foreground/60"
          style={{ left: `${clamp(baseline)}%` }}
        />
        <span
          className="absolute -top-1.5 h-5.5 w-1 -translate-x-1/2 rounded-sm bg-foreground"
          style={{ left: `${clamp(target)}%` }}
        />
      </div>
      <div className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
        <span>Ban đầu {pct(baseline)}</span>
        <span>
          Hiện tại{" "}
          <b className="text-foreground">
            {current != null ? pct(current) : "chưa có"}
          </b>
        </span>
        <span>
          Mục tiêu <b className="text-foreground">{pct(target)}</b>
        </span>
      </div>
    </div>
  );
}

// ---------- Bài làm gần đây ----------

function RecentAttempts({ data }: { data: Loadable<Attempt[]> }) {
  const recent = (data ?? [])
    .filter((a) => a.status === "submitted" && a.submittedAt)
    .sort(
      (a, b) =>
        new Date(b.submittedAt!).getTime() - new Date(a.submittedAt!).getTime(),
    )
    .slice(0, 5);
  if (data === null) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-bold">Bài làm gần đây</CardTitle>
        {recent.length > 0 && (
          <CardAction>
            <Button
              variant="link"
              className="px-0"
              render={<Link href="/practice/history" />}
              nativeButton={false}
            >
              Xem lịch sử
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {data === undefined ? (
          <RowsSkeleton rows={3} />
        ) : recent.length === 0 ? (
          <EmptyState
            icon={History}
            message="Chưa có bài làm nào. Bắt đầu từ chặng đang học ở trên."
          />
        ) : (
          <ul className="flex flex-col divide-y">
            {recent.map((a) => (
              <li key={a.id}>
                <Link
                  href={`/practice/results/${a.id}`}
                  className="flex items-center justify-between gap-4 py-3 text-sm hover:bg-muted/50"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold">{attemptLabel(a)}</span>
                    <span className="text-xs text-muted-foreground">
                      {format(new Date(a.submittedAt!), "HH:mm dd/MM/yyyy")}
                    </span>
                  </span>
                  {a.mode === "exam" &&
                    a.scope === "full" &&
                    a.scores?.total != null && (
                      <span className="font-display text-lg font-bold tabular-nums">
                        {a.scores.total}
                      </span>
                    )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function attemptLabel(a: Attempt) {
  if (a.scope === "targeted") return "Luyện theo chủ đề";
  if (a.scope === "listening")
    return a.mode === "exam" ? "Thi phần Nghe" : "Luyện phần Nghe";
  if (a.scope === "reading")
    return a.mode === "exam" ? "Thi phần Đọc" : "Luyện phần Đọc";
  if (a.scope?.startsWith("parts-"))
    return `Luyện Part ${a.scope.slice(6).split("-").join(", ")}`;
  return a.mode === "exam" ? "Thi thử" : "Luyện đề";
}
