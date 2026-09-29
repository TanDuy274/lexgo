"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Map as MapIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getAttemptReport, type AttemptReport } from "@/lib/analytics-api";
import {
  getCurrentPath,
  MAX_TASK_ATTEMPTS,
  type LearningPath,
  type PathTask,
} from "@/lib/learning-path-api";
import { partLabel } from "@/lib/toeic";

/** Xong chặng → ai-svc lập lại lộ trình nền (tối đa ~20 giây): hỏi lại mỗi 5 giây, tối đa 8 lần. */
const REPLAN_POLL_MS = 5000;
const REPLAN_POLL_TRIES = 8;

const DIFFICULTY_LABEL = { easy: "Dễ", medium: "Vừa", hard: "Khó" } as const;
const pct = (v: number) => `${Math.round(v)}%`;

type View =
  | { kind: "replanned"; path: LearningPath }
  | { kind: "completed"; tasks: PathTask[]; stageDone: boolean }
  | { kind: "progress"; task: PathTask; now: number };

function taskName(t: PathTask) {
  const name =
    t.dimensionType === "part" && t.dimensionId != null
      ? partLabel(t.dimensionId)
      : (t.dimensionName ?? "");
  return t.difficulty
    ? `${name} · mức ${DIFFICULTY_LABEL[t.difficulty]}`
    : name;
}

/**
 * Bài vừa nộp tác động tới lộ trình thế nào (docs/ke_hoach_hoan_thien_B.md L5c): task vừa đạt mục tiêu,
 * chặng xong → lộ trình được lập lại, hoặc tiến độ của task đang làm. Không liên quan thì ẩn.
 */
function viewOf(path: LearningPath, report: AttemptReport): View | null {
  const submitted = new Date(report.submitted_at).getTime();
  // Lộ trình lập sau khi nộp bài = bài này làm xong chặng (C4 → C5)
  if (new Date(path.createdAt).getTime() > submitted && path.planReason) {
    return { kind: "replanned", path };
  }
  const tasks = path.modules.flatMap((m) => m.tasks.map((t) => ({ t, m })));
  const justDone = tasks.filter(
    ({ t }) =>
      t.status === "completed" &&
      t.completedAt &&
      new Date(t.completedAt).getTime() >= submitted,
  );
  if (justDone.length) {
    return {
      kind: "completed",
      tasks: justDone.map(({ t }) => t),
      stageDone: justDone.some(({ m }) => m.status === "completed"),
    };
  }
  // Task đang làm của chặng đang học mà bài này có tác động tới chiều năng lực của nó
  const current = path.modules
    .find((m) => m.status === "in_progress")
    ?.tasks.find(
      (t) => t.status !== "completed" && t.taskType === "targeted_practice",
    );
  const change = current
    ? report.mastery_changes.find(
        (c) =>
          c.dimension_type === current.dimensionType &&
          c.dimension_id === current.dimensionId,
      )
    : undefined;
  return current && change
    ? { kind: "progress", task: current, now: change.after_pct }
    : null;
}

export function PathProgressBlock({ attemptId }: { attemptId: string }) {
  const [view, setView] = useState<View | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const report = await getAttemptReport(attemptId).catch(() => null);
      if (!report) return;
      for (let i = 0; alive; i++) {
        const path = await getCurrentPath().catch(() => null);
        const v = path ? viewOf(path, report) : null;
        if (!alive) return;
        setView(v);
        // Chờ lộ trình mới khi bài này vừa làm xong một chặng
        if (!(v?.kind === "completed" && v.stageDone) || i >= REPLAN_POLL_TRIES)
          return;
        await new Promise((r) => setTimeout(r, REPLAN_POLL_MS));
      }
    })();
    return () => {
      alive = false;
    };
  }, [attemptId]);

  if (!view) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-bold">Tiến độ lộ trình</CardTitle>
        <CardAction>
          <Button
            variant="link"
            className="px-0"
            render={<Link href="/journey" />}
            nativeButton={false}
          >
            Xem lộ trình
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {view.kind === "replanned" ? (
          <p className="flex items-start gap-2">
            <MapIcon className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              Lộ trình đã được cập nhật theo năng lực mới
              {view.path.planReason ? (
                <>
                  : <b>{view.path.planReason}</b>
                </>
              ) : null}
              . Chặng tiếp theo:{" "}
              <b>
                {
                  view.path.modules.find((m) => m.status === "in_progress")
                    ?.title
                }
              </b>
              .
            </span>
          </p>
        ) : view.kind === "completed" ? (
          <>
            {view.tasks.map((t) => (
              <p key={t.id} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                <span>
                  Hoàn thành: <b>{taskName(t)}</b>
                  {t.baselineMasteryPct != null && t.scoreAchieved != null && (
                    <span className="text-muted-foreground">
                      {" "}
                      ({pct(t.baselineMasteryPct)} → {pct(t.scoreAchieved)})
                    </span>
                  )}
                </span>
              </p>
            ))}
            {view.stageDone && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Bạn đã xong một chặng. Hệ thống đang cập nhật chặng tiếp theo
                theo năng lực mới…
              </p>
            )}
          </>
        ) : (
          <p>
            <b>{taskName(view.task)}</b>: hiện tại <b>{pct(view.now)}</b>
            {view.task.targetMasteryPct != null && (
              <> / mục tiêu {pct(view.task.targetMasteryPct)}</>
            )}
            <span className="text-muted-foreground">
              {" "}
              · lượt {view.task.attemptsCount ?? 0}/{MAX_TASK_ATTEMPTS}
            </span>
          </p>
        )}
      </CardContent>
    </Card>
  );
}
