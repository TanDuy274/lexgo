"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Map as MapIcon, Trophy } from "lucide-react";
import type { AttemptReport } from "@/lib/analytics-api";
import {
  getCurrentPath,
  isDiagnosticPath,
  MAX_TASK_ATTEMPTS,
  type LearningPath,
  type PathTask,
} from "@/lib/learning-path-api";
import { dictationHref, partLabel, targetedPracticeHref, targetType } from "@/lib/toeic";

/** Xong bài chẩn đoán → ai-svc dựng lộ trình thật nền (tối đa ~20 giây): hỏi lại mỗi 5 giây, tối đa 8 lần. */
const REPLAN_POLL_MS = 5000;
const REPLAN_POLL_TRIES = 8;
/** Lộ trình lập trong khoảng này sau lúc nộp bài mới tính là do bài đó dựng lại. */
const REPLAN_WINDOW_MS = 10 * 60_000;

const DIFFICULTY_LABEL = { easy: "Dễ", medium: "Vừa", hard: "Khó" } as const;
const pct = (v: number) => `${Math.round(v)}%`;

/**
 * `stage`: bài này đóng chặng nào. "next" = mở chặng kế (tên ở `nextStage`), "path" = xong lộ trình,
 * "diagnostic" = xong bài chẩn đoán, lộ trình thật đang được dựng.
 */
export type PathView =
  | { kind: "replanned"; path: LearningPath }
  | {
      kind: "completed";
      tasks: PathTask[];
      stage: "none" | "next" | "path" | "diagnostic";
      nextStage?: string;
    }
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
  // Lộ trình lập ngay sau khi nộp bài = bài này làm xong bài chẩn đoán / chặng (C4 → C5).
  // Lập muộn hơn (bấm cập nhật, đổi mục tiêu) thì không phải do bài này: bài cũ không báo "đã dựng".
  const plannedAfter = new Date(path.createdAt).getTime() - submitted;
  if (plannedAfter > 0 && plannedAfter <= REPLAN_WINDOW_MS && path.planReason) {
    return { kind: "replanned", path };
  }
  const tasks = path.modules.flatMap((m) => m.tasks.map((t) => ({ t, m })));
  const justDone = tasks.filter(
    ({ t }) =>
      t.status === "completed" &&
      t.completedAt &&
      new Date(t.completedAt).getTime() >= submitted &&
      new Date(t.completedAt).getTime() - submitted <= REPLAN_WINDOW_MS,
  );
  if (justDone.length) {
    const stageDone = justDone.some(({ m }) => m.status === "completed");
    const nextStage = path.modules.find((m) => m.status === "in_progress");
    return {
      kind: "completed",
      tasks: justDone.map(({ t }) => t),
      stage: !stageDone
        ? "none"
        : path.status !== "completed"
          ? "next"
          : isDiagnosticPath(path)
            ? "diagnostic"
            : "path",
      nextStage: nextStage?.title,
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
 * Lộ trình hiện tại và tác động của bài vừa nộp. Bài làm xong bài chẩn đoán thì chờ lộ trình thật
 * (ai-svc dựng nền) để nút "nhiệm vụ tiếp theo" trỏ đúng chặng đầu của lộ trình đó.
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
          !(view?.kind === "completed" && view.stage === "diagnostic") ||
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
            Đã dựng lộ trình theo kết quả của bạn. Chặng đầu tiên:{" "}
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
          {view.stage === "next" && (
            <p className="flex items-start gap-2.5">
              <MapIcon className="mt-0.5 size-4.5 shrink-0 text-primary" />
              <span>
                Xong một chặng! Chặng tiếp theo: <b>{view.nextStage}</b>.
              </span>
            </p>
          )}
          {view.stage === "path" && (
            <p className="flex items-start gap-2.5">
              <Trophy className="mt-0.5 size-4.5 shrink-0 text-success" />
              <span>
                Bạn đã <b>hoàn thành lộ trình</b>. Mở Lộ trình học để lập lộ
                trình tiếp theo.
              </span>
            </p>
          )}
          {view.stage === "diagnostic" && (
            <p className="flex items-center gap-2.5 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Bạn đã xong bài chẩn đoán, hệ thống đang dựng lộ trình…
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
  if (path?.status === "completed" && !isDiagnosticPath(path)) {
    return { label: "Lập lộ trình tiếp theo", href: "/journey" };
  }
  const task = path?.modules
    .find((m) => m.status === "in_progress")
    ?.tasks.find((t) => t.status !== "completed");
  if (!task) return null;
  if (task.taskType === "targeted_practice" && task.dimensionId != null) {
    return {
      label: "Làm nhiệm vụ tiếp theo",
      href: targetedPracticeHref({
        type: targetType(task.dimensionType),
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
  if (task.taskType === "dictation" && task.referenceId && task.dimensionId != null) {
    return {
      label: "Nghe chép tiếp",
      href: dictationHref(task.referenceId, task.dimensionId),
    };
  }
  return { label: "Mở lộ trình", href: "/journey" };
}
