"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import {
  getAttemptReport,
  getNextActions,
  type AttemptReport,
  type ErrorType,
  type NextAction,
} from "@/lib/analytics-api";
import { partLabel } from "@/lib/toeic";
import { nextActionHref } from "@/components/dashboard/dashboard-cards";
import { cn } from "@/lib/utils";

/**
 * Phân tích sau bài (analytics-svc /me/attempts/{id}/report), theo artboard ResultV2:
 * "Sau bài này" (thay đổi lớn nhất) · tóm tắt câu sai · phân tích chi tiết thu gọn.
 */

type Report = AttemptReport;

const ERROR_ORDER: ErrorType[] = [
  "knowledge_gap",
  "slip",
  "guess_careless",
  "slow_correct",
];
/** Cách nói với người học, thay cho tên loại lỗi của mô hình */
const ERROR_PHRASE: Record<ErrorType, string> = {
  knowledge_gap: "chưa nắm kiến thức",
  slip: "lỡ sai",
  guess_careless: "làm quá nhanh",
  slow_correct: "đúng nhưng chậm",
};
const ERROR_DOT: Record<ErrorType, string> = {
  knowledge_gap: "bg-primary",
  slip: "bg-chart-3",
  guess_careless: "bg-chart-5",
  slow_correct: "bg-muted-foreground/50",
};
/** Liệt kê từng câu khi ít câu sai; nhiều hơn thì tóm theo loại lỗi */
const LIST_WRONG_MAX = 5;

/** undefined = đang tải · null = analytics chưa xử lý xong · "error" = lỗi */
export function useAttemptReport(attemptId: string) {
  const [report, setReport] = useState<Report | null | undefined | "error">(
    undefined,
  );
  useEffect(() => {
    const ctrl = new AbortController();
    getAttemptReport(attemptId, { signal: ctrl.signal })
      .then(setReport)
      .catch(() => {
        if (!ctrl.signal.aborted) setReport("error");
      });
    return () => ctrl.abort();
  }, [attemptId]);
  return report;
}

const changeName = (c: Report["mastery_changes"][number]) =>
  c.dimension_type === "part" ? partLabel(c.dimension_id) : c.name;

/** 2–3 thay đổi mastery lớn nhất của bài (cả Part lẫn chủ đề). */
export function MasteryChanges({ report }: { report: Report }) {
  const top = [...report.mastery_changes]
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 3);
  if (!top.length) return null;
  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm font-semibold text-muted-foreground">
        Sau bài này
      </span>
      <ul className="flex flex-col gap-2.5">
        {top.map((c) => (
          <li
            key={`${c.dimension_type}${c.dimension_id}`}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-4 text-sm"
          >
            <span className="truncate font-semibold">{changeName(c)}</span>
            <span className="flex items-baseline gap-2">
              <span className="text-muted-foreground">
                {Math.round(c.before_pct)}% →
              </span>
              <b>{Math.round(c.after_pct)}%</b>
              <Delta value={c.delta} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Delta({ value }: { value: number }) {
  const r = Math.round(value);
  if (r === 0)
    return (
      <span className="w-9 text-right text-xs text-muted-foreground">±0</span>
    );
  const up = r > 0;
  return (
    <span
      className={cn(
        "inline-flex w-9 items-center justify-end gap-0.5 text-xs font-bold",
        up ? "text-success" : "text-destructive",
      )}
    >
      {up ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
      {Math.abs(r)}
    </span>
  );
}

/** "2 câu sai" + một dòng: số câu kèm loại lỗi (ít câu) hoặc tỉ lệ theo loại lỗi (nhiều câu). */
export function WrongSummary({
  report,
  questionNumbers,
}: {
  report: Report;
  questionNumbers: Map<string, number>;
}) {
  const wrong = report.errors.filter((e) => !e.is_correct);
  if (!wrong.length) {
    return (
      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-bold">Không sai câu nào</h2>
        <p className="text-sm text-muted-foreground">
          Bạn làm đúng toàn bộ bài này.
        </p>
      </section>
    );
  }
  const byType = ERROR_ORDER.map((t) => ({
    t,
    n: wrong.filter((e) => e.error_type === t).length,
  }))
    .filter((g) => g.n > 0)
    .sort((a, b) => b.n - a.n);
  const num = (id: string) =>
    questionNumbers.has(id) ? `câu ${questionNumbers.get(id)}` : null;
  const listed =
    wrong.length <= LIST_WRONG_MAX && wrong.every((e) => num(e.question_id));
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xl font-bold">{wrong.length} câu sai</h2>
      <p className="text-sm leading-6">
        {listed
          ? wrong.map((e, i) => (
              <span key={e.question_id}>
                {i > 0 && (i === wrong.length - 1 ? " và " : ", ")}
                {i === 0
                  ? `C${num(e.question_id)!.slice(1)}`
                  : num(e.question_id)}{" "}
                ({ERROR_PHRASE[e.error_type]})
              </span>
            ))
          : byType.slice(0, 2).map((g, i) => (
              <span key={g.t}>
                {i > 0 && ", "}
                <b>{i === 0 ? `${g.n} câu` : `${g.n}`}</b>{" "}
                {i === 0 ? `do ${ERROR_PHRASE[g.t]}` : ERROR_PHRASE[g.t]}
              </span>
            ))}
        .{" "}
        <span className="text-muted-foreground">
          Xem lại để đọc giải thích từng câu.
        </span>
      </p>
    </section>
  );
}

/**
 * Gợi ý dự phòng khi người học chưa có lộ trình: chỉ chọn trong next-actions (chủ đề đủ câu, số câu thật),
 * ưu tiên chủ đề / Part đang sai lặp lại, rồi Part đúng ít nhất trong bài, cuối cùng là gợi ý số 1.
 */
export function usePracticeSuggestion(report: Report | null | undefined) {
  const [actions, setActions] = useState<NextAction[]>([]);
  useEffect(() => {
    getNextActions()
      .then((r) => setActions(r.actions))
      .catch(() => {});
  }, []);
  if (!report || !actions.length) return null;
  const recurring = [...report.recurring]
    .sort((a, b) => b.wrong_in_last_10 - a.wrong_in_last_10)
    .map((r) => r.name);
  const weakPart = [...report.by_part]
    .filter((p) => p.total >= 3)
    .sort((a, b) => a.correct / a.total - b.correct / b.total)[0];
  const pick =
    recurring.map((n) => actions.find((a) => a.name === n)).find(Boolean) ??
    actions.find(
      (a) =>
        weakPart &&
        a.dimension_type === "part" &&
        a.dimension_id === weakPart.dimension_id,
    ) ??
    actions[0];
  const name =
    pick.dimension_type === "part" ? partLabel(pick.dimension_id) : pick.name;
  return {
    label: `Luyện ${pick.suggested.n_questions} câu ${name}`,
    href: nextActionHref(pick),
  };
}

// ---------- Phân tích chi tiết (thu gọn sẵn) ----------

export function DetailedAnalysis({
  report,
  questionNumbers,
}: {
  report: Report;
  questionNumbers: Map<string, number>;
}) {
  const parts = [...report.by_part].sort(
    (a, b) => a.dimension_id - b.dimension_id,
  );
  const after = new Map(
    report.mastery_changes
      .filter((c) => c.dimension_type === "part")
      .map((c) => [c.dimension_id, c]),
  );
  const groups = ERROR_ORDER.map((t) => ({
    t,
    items: report.errors.filter((e) => e.error_type === t),
  })).filter((g) => g.items.length > 0);
  return (
    <details className="group border-t pt-4 text-sm">
      <summary className="cursor-pointer font-semibold text-muted-foreground hover:text-foreground">
        Phân tích chi tiết (theo Part, từng câu cần xem lại)
      </summary>
      <div className="mt-5 flex flex-col gap-8">
        <p className="text-muted-foreground">
          Trung bình {Math.round(report.summary.avg_time_seconds)} giây/câu ·
          đúng {report.summary.correct}/{report.summary.total} câu
        </p>
        {parts.length > 0 && (
          <table className="w-full">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="pb-2 font-semibold">Part</th>
                <th className="pb-2 text-right font-semibold">
                  Đúng trong bài
                </th>
                <th className="pb-2 text-right font-semibold">
                  Mức thành thạo sau bài
                </th>
              </tr>
            </thead>
            <tbody>
              {parts.map((p) => {
                const c = after.get(p.dimension_id);
                return (
                  <tr key={p.dimension_id} className="border-b last:border-0">
                    <td className="py-2.5 font-semibold">
                      {partLabel(p.dimension_id)}
                    </td>
                    <td className="py-2.5 text-right tabular-nums">
                      {p.correct}/{p.total}
                    </td>
                    <td className="py-2.5 text-right tabular-nums">
                      {c ? (
                        <span className="inline-flex items-center gap-2">
                          {Math.round(c.after_pct)}%
                          <Delta value={c.delta} />
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {groups.map((g) => (
          <div key={g.t} className="flex flex-col gap-2">
            <h3 className="flex items-center gap-2 font-semibold">
              <span className={cn("size-2.5 rounded-full", ERROR_DOT[g.t])} />
              {ERROR_PHRASE[g.t].charAt(0).toUpperCase() +
                ERROR_PHRASE[g.t].slice(1)}
              <span className="font-normal text-muted-foreground">
                · {g.items.length} câu
              </span>
            </h3>
            <ul className="flex flex-col divide-y rounded-lg border">
              {g.items.map((e) => (
                <li
                  key={e.question_id}
                  className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2"
                >
                  <span className="w-16 shrink-0 font-semibold tabular-nums">
                    {questionNumbers.has(e.question_id)
                      ? `Câu ${questionNumbers.get(e.question_id)}`
                      : "Câu"}
                  </span>
                  <span className="w-14 shrink-0 text-muted-foreground">
                    Part {e.part_id}
                  </span>
                  <span className="min-w-0 flex-1 text-muted-foreground">
                    {e.reason}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <p className="text-xs text-muted-foreground">
          Mức thành thạo tính từ mọi bài bạn đã làm, không chỉ bài này. Xem đầy
          đủ ở{" "}
          <Link
            href="/analytics"
            className="font-semibold text-foreground hover:underline"
          >
            Năng lực của tôi
          </Link>
          .
        </p>
      </div>
    </details>
  );
}
