"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import {
  CheckCircle2,
  ChevronRight,
  History,
  Loader2,
  Map as MapIcon,
  RefreshCw,
  Trophy,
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
  dictationProgress,
  getCurrentPath,
  isDiagnosticPath,
  MAX_TASK_ATTEMPTS,
  requestReplan,
  type Difficulty,
  type LearningPath,
  type PathModule,
  type PathTask,
} from "@/lib/learning-path-api";
import { dictationHref, partLabel, targetedPracticeHref } from "@/lib/toeic";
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
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { CraneIcon } from "@/components/lexgo/crane-icon";
import { EmptyState, RowsSkeleton } from "@/components/lexgo/empty-state";
import { PageHeader } from "@/components/lexgo/page-header";
import type { Loadable } from "@/components/dashboard/dashboard-cards";

type ExamGoal = {
  id?: string;
  targetScore?: string | null;
  targetDate?: string | null;
  dailyMinutes?: number | string | null;
};

type Attempt = {
  id: string;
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
  dictation: "Nghe chép",
  mini_test: "Mini Test",
  full_test: "Full Test",
  vocab_practice: "Ôn từ vựng",
  lesson: "Bài học",
};

const STAGE_STATE: Record<PathModule["status"], string> = {
  completed: "xong",
  in_progress: "đang học",
  locked: "chưa mở",
};

/** Poll C8 sau khi yêu cầu lập lại lộ trình: mỗi 2 giây, tối đa 15 lần (hợp đồng C6). */
const POLL_MS = 2000;
const POLL_TRIES = 15;

/**
 * Lộ trình học thích ứng (docs/ke_hoach_hoan_thien_truoc_demo.md §3): chặng và task do thuật toán chọn
 * từ mức thành thạo; mỗi task có mục tiêu mastery, tự hoàn thành khi đạt; xong chặng thì mở chặng kế,
 * xong chặng cuối thì lộ trình hoàn thành và người học lập lộ trình tiếp theo từ năng lực mới.
 * Bố cục theo artboard Journey trong canvas thiết kế: thanh các chặng, thẻ chặng đang xem, bài làm gần đây.
 */
export default function JourneyPage() {
  const [path, setPath] = useState<Loadable<LearningPath>>(undefined);
  const [pathError, setPathError] = useState(false);
  const [goal, setGoal] = useState<Loadable<ExamGoal>>(undefined);
  const [mastery, setMastery] = useState<Loadable<Mastery>>(undefined);
  const [prediction, setPrediction] = useState<Loadable<Prediction>>(undefined);
  const [attempts, setAttempts] = useState<Loadable<Attempt[]>>(undefined);
  const [selected, setSelected] = useState<string | null>(null);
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
      .then((g: ExamGoal | null) => setGoal(g))
      .catch(() => setGoal(null));
    return () => {
      polling.current = false;
    };
  }, [loadPath]);

  const targetScore = parseInt(goal?.targetScore ?? "", 10) || null;
  const canReplan = !!goal?.id && !!targetScore;
  const completed = path?.status === "completed";
  // Xong bài chẩn đoán → server tự dựng lộ trình thật (C5); trang chờ lộ trình mới xuất hiện
  const diagnosticDone = completed && isDiagnosticPath(path);
  const [buildTimedOut, setBuildTimedOut] = useState(false);

  const pathId = path?.id ?? null;
  useEffect(() => {
    if (!diagnosticDone) return;
    let alive = true;
    (async () => {
      for (let i = 0; i < POLL_TRIES && alive; i++) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        const p = await loadPath();
        if (p && p.id !== pathId) return;
      }
      if (alive) setBuildTimedOut(true);
    })();
    return () => {
      alive = false;
    };
  }, [diagnosticDone, pathId, loadPath]);

  useEffect(() => {
    if (!completed) return;
    getPrediction()
      .then(setPrediction)
      .catch(() => setPrediction(null));
  }, [completed]);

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
        setSelected(null);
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

  const modules = path?.modules ?? [];
  const current = modules.find((m) => m.status === "in_progress") ?? modules[0];
  const shown = modules.find((m) => m.id === selected) ?? current;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-8">
      <PageHeader
        title="Lộ trình học"
        description={
          <HeaderLine goal={goal} targetScore={targetScore} path={path} />
        }
        action={
          path && !completed ? (
            <Button
              variant="outline"
              size="lg"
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
        <>
          {completed && (
            <PathCompleted
              path={path}
              mastery={mastery}
              prediction={prediction}
              targetScore={targetScore}
              waiting={diagnosticDone && !buildTimedOut}
              replanning={replan.state === "pending"}
              onReplan={canReplan ? onReplan : undefined}
            />
          )}
          {modules.length > 1 && (
            <StageStepper
              modules={modules}
              shownId={shown?.id}
              onSelect={setSelected}
            />
          )}
          {shown && (
            <StageCard
              index={modules.indexOf(shown) + 1}
              module={shown}
              mastery={mastery}
              onTaskDone={loadPath}
            />
          )}
        </>
      )}

      <RecentAttempts data={attempts} />
    </div>
  );
}

// ---------- Đầu trang ----------

function weeksUntil(date: Date | null) {
  if (!date) return null;
  const w = Math.ceil((date.getTime() - Date.now()) / (7 * 86_400_000));
  return Number.isFinite(w) ? w : null;
}

/** "Mục tiêu 750 · còn 9 tuần · cập nhật 18:57 27/09 vì: Hoàn thành chặng Part 5" */
function HeaderLine({
  goal,
  targetScore,
  path,
}: {
  goal: Loadable<ExamGoal>;
  targetScore: number | null;
  path: Loadable<LearningPath>;
}) {
  const weeks = weeksUntil(goal?.targetDate ? new Date(goal.targetDate) : null);
  const parts: React.ReactNode[] = [];
  if (targetScore)
    parts.push(
      <>
        Mục tiêu <b className="text-foreground">{targetScore}</b>
      </>,
    );
  if (weeks != null && weeks > 0) parts.push(`còn ${weeks} tuần`);
  if (path) {
    parts.push(
      <>
        cập nhật {format(new Date(path.createdAt), "HH:mm dd/MM")}
        {path.planReason && (
          <>
            {" "}
            vì: <span className="text-foreground">{path.planReason}</span>
          </>
        )}
      </>,
    );
  }
  if (!parts.length)
    return <>Chặng và mục tiêu do hệ thống chọn từ mức thành thạo của bạn.</>;
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && " · "}
          {p}
        </span>
      ))}
    </>
  );
}

// ---------- Hoàn thành lộ trình ----------

/** Kết quả mỗi chặng: chiều năng lực của chặng, lúc lập lộ trình → hiện tại. */
function stageOutcomes(path: LearningPath, mastery: Loadable<Mastery>) {
  return path.modules.flatMap((m) => {
    const tasks = m.tasks.filter(isTargeted);
    const first = tasks[0];
    if (!first || first.baselineMasteryPct == null) return [];
    const now =
      currentMastery(mastery, first) ??
      tasks.reduce<number | null>(
        (best, t) =>
          t.scoreAchieved != null && (best == null || t.scoreAchieved > best)
            ? t.scoreAchieved
            : best,
        null,
      );
    return [
      {
        id: m.id,
        name: taskName(first),
        from: first.baselineMasteryPct,
        now,
      },
    ];
  });
}

function PathCompleted({
  path,
  mastery,
  prediction,
  targetScore,
  waiting,
  replanning,
  onReplan,
}: {
  path: LearningPath;
  mastery: Loadable<Mastery>;
  prediction: Loadable<Prediction>;
  targetScore: number | null;
  /** Xong bài chẩn đoán, lộ trình thật đang được dựng */
  waiting: boolean;
  replanning: boolean;
  onReplan?: () => void;
}) {
  if (isDiagnosticPath(path)) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-4">
          <div className="flex flex-col gap-1.5">
            <h2 className="font-display text-2xl font-bold">
              Bạn đã xong bài chẩn đoán
            </h2>
            <p className="text-sm text-muted-foreground">
              {waiting
                ? "Hệ thống đang dựng lộ trình từ những phần bạn đang yếu nhất…"
                : "Lộ trình mới đang được dựng lâu hơn dự kiến. Bấm để dựng lại."}
            </p>
          </div>
          {waiting ? (
            <Loader2 className="size-5 animate-spin text-primary" />
          ) : (
            onReplan && (
              <Button onClick={onReplan} disabled={replanning}>
                {replanning ? "Đang dựng lộ trình…" : "Dựng lộ trình"}
              </Button>
            )
          )}
        </CardContent>
      </Card>
    );
  }

  const nTasks = path.modules.reduce((n, m) => n + m.tasks.length, 0);
  const outcomes = stageOutcomes(path, mastery);
  const total = prediction?.total ?? null;
  const reached = total != null && targetScore != null && total.point >= targetScore;

  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        <div className="flex items-start gap-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-success/15 text-success">
            <Trophy className="size-6" />
          </span>
          <div className="flex flex-col gap-1">
            <h2 className="font-display text-2xl font-bold text-balance">
              Bạn đã hoàn thành lộ trình
            </h2>
            <p className="text-sm text-muted-foreground">
              {path.modules.length} chặng · {nTasks} nhiệm vụ. Lộ trình tiếp
              theo sẽ chọn lại từ năng lực mới nhất của bạn.
            </p>
          </div>
        </div>

        {outcomes.length > 0 && (
          <ul className="flex flex-col gap-2 text-sm">
            {outcomes.map((o) => (
              <li key={o.id} className="flex items-center gap-3">
                <CheckCircle2 className="size-4.5 shrink-0 text-success" />
                <span className="grow">{o.name}</span>
                <span className="tabular-nums text-muted-foreground">
                  {pct(o.from)} →{" "}
                  <b className="text-foreground">
                    {o.now != null ? pct(o.now) : "?"}
                  </b>
                </span>
              </li>
            ))}
          </ul>
        )}

        {total && (
          <p className="text-sm">
            Điểm dự đoán hiện tại khoảng <b>{total.point}</b>{" "}
            <span className="text-muted-foreground">
              ({total.low}–{total.high})
            </span>
            {targetScore != null &&
              (reached ? (
                <>
                  , đã chạm mục tiêu <b>{targetScore}</b>.
                </>
              ) : (
                <>
                  , còn cách mục tiêu {targetScore} khoảng{" "}
                  <b>{targetScore - total.point}</b> điểm.
                </>
              ))}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {onReplan && (
            <Button size="lg" onClick={onReplan} disabled={replanning}>
              <RefreshCw className={cn(replanning && "animate-spin")} />
              {replanning ? "Đang lập lộ trình…" : "Lập lộ trình tiếp theo"}
            </Button>
          )}
          <Button
            variant="outline"
            size="lg"
            render={<Link href="/goal-setting" />}
            nativeButton={false}
          >
            {reached ? "Nâng mục tiêu" : "Đổi mục tiêu"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------- Thanh các chặng ----------

/** Lộ trình cũ do LLM đặt tên thường tự thêm "Chặng 1:" */
function stageTitle(m: PathModule) {
  return m.title.normalize("NFC").replace(/^\s*chặng\s*\d+\s*[:.\-–]\s*/iu, "");
}

function StageStepper({
  modules,
  shownId,
  onSelect,
}: {
  modules: PathModule[];
  shownId?: string;
  onSelect: (id: string) => void;
}) {
  return (
    <Card>
      <CardContent>
        <ol className="grid gap-3 sm:auto-cols-fr sm:grid-flow-col">
          {modules.map((m, i) => {
            const locked = m.status === "locked";
            const active = m.id === shownId;
            return (
              <li key={m.id}>
                <button
                  type="button"
                  disabled={locked}
                  aria-current={active ? "step" : undefined}
                  onClick={() => onSelect(m.id)}
                  className="flex w-full cursor-pointer flex-col gap-2 rounded-md text-left disabled:cursor-default"
                >
                  <span
                    className={cn(
                      "h-1.5 rounded-full",
                      m.status === "completed"
                        ? "bg-success"
                        : m.status === "in_progress"
                          ? "bg-primary"
                          : "bg-muted",
                    )}
                  />
                  <span className="text-xs font-bold text-muted-foreground">
                    Chặng {i + 1} · {STAGE_STATE[m.status]}
                  </span>
                  <span
                    className={cn(
                      "text-sm leading-5 text-pretty",
                      active ? "font-bold" : "font-medium",
                      locked && "text-muted-foreground",
                    )}
                  >
                    {stageTitle(m)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}

// ---------- Chặng đang xem ----------

function StageCard({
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
  const done = m.tasks.filter((t) => t.status === "completed").length;
  // Task đang làm = task đầu tiên chưa xong của chặng đang học; chỉ task này có nút và thanh tiến độ
  const currentId =
    m.status === "in_progress"
      ? m.tasks.find((t) => t.status !== "completed")?.id
      : undefined;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex max-w-2xl flex-col gap-1.5">
            <Badge variant="outline">
              Chặng {index} · {STAGE_STATE[m.status]}
            </Badge>
            <h2 className="font-display text-2xl font-bold text-balance">
              {stageTitle(m)}
            </h2>
            {m.description && (
              <p className="flex gap-2 text-sm text-muted-foreground">
                <CraneIcon className="mt-0.5 text-secondary" />
                <span>{m.description}</span>
              </p>
            )}
          </div>
          {m.tasks.length > 0 && (
            <div className="flex w-56 flex-col gap-1.5">
              <div className="flex justify-between text-sm">
                <span className="font-semibold">Tiến độ chặng</span>
                <b className="tabular-nums">
                  {done} / {m.tasks.length}
                </b>
              </div>
              <Progress
                value={(done / m.tasks.length) * 100}
                aria-label={`Đã xong ${done} trên ${m.tasks.length} nhiệm vụ`}
                className="[&_[data-slot=progress-track]]:h-2"
              />
            </div>
          )}
        </div>
        <Separator />
        {m.tasks.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Chặng này chưa có nhiệm vụ. Bấm &quot;Cập nhật lộ trình&quot; để hệ
            thống dựng lại từ năng lực hiện tại.
          </p>
        ) : (
          <ol className="flex flex-col gap-2">
            {m.tasks.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                isCurrent={t.id === currentId}
                current={currentMastery(mastery, t)}
                onDone={onTaskDone}
              />
            ))}
          </ol>
        )}
      </CardContent>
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

const pct = (v: number) => `${Math.round(v)}%`;

function isTargeted(t: PathTask) {
  return t.taskType === "targeted_practice" && t.dimensionId != null;
}

function isDictation(t: PathTask) {
  return t.taskType === "dictation" && t.dimensionId != null && !!t.referenceId;
}

function taskName(t: PathTask) {
  if (isDictation(t)) return `Nghe chép ${partLabel(t.dimensionId!)}`;
  if (!isTargeted(t)) return TASK_LABEL[t.taskType];
  return t.dimensionType === "part"
    ? partLabel(t.dimensionId!)
    : (t.dimensionName ?? "");
}

/** Một dòng meta ngắn cho mỗi task. */
function taskMeta(t: PathTask, isCurrent: boolean) {
  if (isDictation(t)) {
    if (t.status === "completed") return "Xong";
    const { done, target } = dictationProgress(t);
    const time = t.estimatedDurationMinutes ? ` · khoảng ${t.estimatedDurationMinutes} phút` : "";
    return `Đã nghe chép ${done}/${target} câu${time}`;
  }
  if (!isTargeted(t)) {
    if (t.status === "completed") return "Xong";
    return t.estimatedDurationMinutes
      ? `Khoảng ${t.estimatedDurationMinutes} phút`
      : "";
  }
  const level = t.difficulty
    ? `Mức ${DIFFICULTY_LABEL[t.difficulty]}`
    : "Luyện mục tiêu";
  if (t.status === "completed") {
    return t.baselineMasteryPct != null && t.scoreAchieved != null
      ? `${pct(t.baselineMasteryPct)} → ${pct(t.scoreAchieved)}`
      : "Xong";
  }
  if (isCurrent)
    return `${level} · lượt ${t.attemptsCount ?? 0}/${MAX_TASK_ATTEMPTS}`;
  return t.targetMasteryPct != null
    ? `${level} · mục tiêu ${pct(t.targetMasteryPct)}`
    : level;
}

function TaskRow({
  task: t,
  isCurrent,
  current,
  onDone,
}: {
  task: PathTask;
  isCurrent: boolean;
  current: number | null;
  onDone: () => void;
}) {
  const completed = t.status === "completed";
  return (
    <li
      className={cn(
        "flex flex-col gap-3 rounded-xl px-4 py-3",
        isCurrent && "bg-muted",
      )}
    >
      <div className="flex min-h-8 items-center gap-3">
        {completed ? (
          <CheckCircle2
            className="size-5 shrink-0 text-success"
            aria-label="Đã xong"
          />
        ) : (
          <span
            aria-hidden
            className={cn(
              "size-4.5 shrink-0 rounded-full",
              isCurrent
                ? "border-[5px] border-primary"
                : "border-2 border-border",
            )}
          />
        )}
        <span className="flex min-w-0 grow flex-col gap-0.5">
          <b className="text-sm">{taskName(t)}</b>
          <span className="text-xs text-muted-foreground">
            {taskMeta(t, isCurrent)}
          </span>
        </span>
        {isCurrent && <TaskAction task={t} onDone={onDone} />}
      </div>
      {isCurrent &&
        isTargeted(t) &&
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

function TaskAction({
  task: t,
  onDone,
}: {
  task: PathTask;
  onDone: () => void;
}) {
  const [saving, setSaving] = useState(false);
  if (isTargeted(t)) {
    const n = t.nQuestions ?? 10;
    return (
      <Button
        size="lg"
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
        size="lg"
        render={<Link href={`/exam/${t.referenceId}`} />}
        nativeButton={false}
      >
        Làm bài
      </Button>
    );
  }
  // Nghe chép: tự xong khi đủ số câu (content-svc báo tiến độ, C4b), không có nút đánh dấu tay
  if (isDictation(t)) {
    return (
      <Button
        size="lg"
        render={<Link href={dictationHref(t.referenceId!, t.dimensionId!)} />}
        nativeButton={false}
      >
        Nghe chép
      </Button>
    );
  }
  // Ôn từ vựng / bài học: không đo được bằng bài làm → người học tự đánh dấu (C7)
  return (
    <div className="flex items-center gap-2">
      {t.taskType === "vocab_practice" && (
        <Button
          variant="ghost"
          render={<Link href="/library/vocab" />}
          nativeButton={false}
        >
          Mở từ vựng
        </Button>
      )}
      <Button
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
  return (
    <div className="flex flex-col gap-1.5 pl-8">
      <div
        className="relative h-2.5 rounded-full bg-card shadow-[inset_0_0_0_1px_var(--border)]"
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
  if (data === null) return null;
  const recent = (data ?? [])
    .filter((a) => a.status === "submitted" && a.submittedAt)
    .sort(
      (a, b) =>
        new Date(b.submittedAt!).getTime() - new Date(a.submittedAt!).getTime(),
    )
    .slice(0, 5);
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
              Xem tất cả
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {data === undefined ? (
          <RowsSkeleton rows={3} />
        ) : recent.length === 0 ? (
          <EmptyState
            icon={History}
            message="Chưa có bài làm nào. Bắt đầu từ chặng đang học ở trên."
          />
        ) : (
          recent.map((a) => (
            <Link
              key={a.id}
              href={`/practice/results/${a.id}`}
              className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto_20px] items-center gap-4 rounded-xl border px-4 py-2 text-sm hover:bg-muted/50"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <b>{attemptLabel(a)}</b>
                <span className="text-xs text-muted-foreground">
                  {format(new Date(a.submittedAt!), "HH:mm dd/MM/yyyy")}
                </span>
              </span>
              {/* Chỉ bài thi Full test có điểm quy đổi đáng tin */}
              <b className="tabular-nums">
                {a.mode === "exam" &&
                a.scope === "full" &&
                a.scores?.total != null
                  ? `${a.scores.total} điểm`
                  : ""}
              </b>
              <ChevronRight className="size-4 text-muted-foreground" />
            </Link>
          ))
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
  return a.mode === "exam" ? "Thi thử Full Test" : "Luyện đề";
}
