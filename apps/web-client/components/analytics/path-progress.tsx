"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Map as MapIcon } from "lucide-react";
import type { AttemptReport } from "@/lib/analytics-api";
import {
  getCurrentPath,
  MAX_TASK_ATTEMPTS,
  type LearningPath,
  type PathTask,
} from "@/lib/learning-path-api";
import { partLabel, targetedPracticeHref } from "@/lib/toeic";

/** Xong chặng → ai-svc lập lại lộ trình nền (tối đa ~20 giây): hỏi lại mỗi 5 giây, tối đa 8 lần. */
const REPLAN_POLL_MS = 5000;
const REPLAN_POLL_TRIES = 8;

const DIFFICULTY_LABEL = { easy: "Dễ", medium: "Vừa", hard: "Khó" } as const;
const pct = (v: number) => `${Math.round(v)}%`;

export type PathView =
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

/** Bài vừa nộp tác động tới lộ trình thế nào; không liên quan thì null. */
function viewOf(path: LearningPath, report: AttemptReport): PathView | null {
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

/**
 * Lộ trình hiện tại và tác động của bài vừa nộp. Bài làm xong một chặng thì chờ lộ trình mới
 * (ai-svc lập lại nền) để nút "nhiệm vụ tiếp theo" trỏ đúng chặng mới.
 */
export function usePathAfterAttempt(report: AttemptReport | null | undefined) {
  const [state, setState] = useState<
    { path: LearningPath | null; view: PathView | null } | undefined
  >(undefined);
  useEffect(() => {
    if (!report) return;
    let alive = true;
    (async () => {
      for (let i = 0; alive; i++) {
        const path = await getCurrentPath().catch(() => null);
        const view = path ? viewOf(path, report) : null;
        if (!alive) return;
        setState({ path, view });
        if (
          !(view?.kind === "completed" && view.stageDone) ||
          i >= REPLAN_POLL_TRIES
        )
          return;
        await new Promise((r) => setTimeout(r, REPLAN_POLL_MS));
      }
    })();
    return () => {
      alive = false;
    };
  }, [report]);
  return state;
}

/** Một dòng trong thẻ kết quả: task vừa xong / lộ trình đã cập nhật / tiến độ task đang làm. */
export function PathProgressLine({ view }: { view: PathView }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl bg-muted px-4 py-3 text-sm">
      {view.kind === "replanned" ? (
        <p className="flex items-start gap-2.5">
          <MapIcon className="mt-0.5 size-4.5 shrink-0 text-primary" />
          <span>
            Lộ trình đã cập nhật theo năng lực mới. Chặng tiếp theo:{" "}
            <b>
              {view.path.modules.find((m) => m.status === "in_progress")?.title}
            </b>
            .
          </span>
        </p>
      ) : view.kind === "completed" ? (
        <>
          {view.tasks.map((t) => (
            <p key={t.id} className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 size-4.5 shrink-0 text-success" />
              <span>
                Xong nhiệm vụ <b>{taskName(t)}</b> của lộ trình
                {t.targetMasteryPct != null &&
                  ` (mục tiêu ${pct(t.targetMasteryPct)})`}
                .
              </span>
            </p>
          ))}
          {view.stageDone && (
            <p className="flex items-center gap-2.5 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Bạn đã xong một chặng, hệ thống đang cập nhật chặng tiếp theo…
            </p>
          )}
        </>
      ) : (
        <p>
          Nhiệm vụ <b>{taskName(view.task)}</b>: hiện tại <b>{pct(view.now)}</b>
          {view.task.targetMasteryPct != null && (
            <> / mục tiêu {pct(view.task.targetMasteryPct)}</>
          )}
          <span className="text-muted-foreground">
            {" "}
            · lượt {view.task.attemptsCount ?? 0}/{MAX_TASK_ATTEMPTS}
          </span>
        </p>
      )}
    </div>
  );
}

/** Nhiệm vụ nên làm tiếp theo lộ trình (task đầu tiên chưa xong của chặng đang học). */
export function nextPathTask(
  path: LearningPath | null,
): { label: string; href: string } | null {
  const task = path?.modules
    .find((m) => m.status === "in_progress")
    ?.tasks.find((t) => t.status !== "completed");
  if (!task) return null;
  if (task.taskType === "targeted_practice" && task.dimensionId != null) {
    return {
      label: "Làm nhiệm vụ tiếp theo",
      href: targetedPracticeHref({
        type: task.dimensionType === "grammar_topic" ? "grammar" : "part",
        id: task.dimensionId,
        name: task.dimensionName ?? "",
        n: task.nQuestions ?? 10,
        difficulty: task.difficulty ?? undefined,
      }),
    };
  }
  if (
    (task.taskType === "mini_test" || task.taskType === "full_test") &&
    task.referenceId
  ) {
    return {
      label: "Làm nhiệm vụ tiếp theo",
      href: `/exam/${task.referenceId}`,
    };
  }
  return { label: "Mở lộ trình", href: "/journey" };
}
