"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  CircleAlert,
  Loader2,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ERROR_TYPE_LABEL,
  getAttemptReport,
  getNextActions,
  type NextAction,
  type AttemptReport,
  type ErrorType,
} from "@/lib/analytics-api";
import { partLabel } from "@/lib/toeic";
import { nextActionHref } from "@/components/dashboard/dashboard-cards";
import { cn } from "@/lib/utils";

const ERROR_ORDER: ErrorType[] = [
  "knowledge_gap",
  "slip",
  "guess_careless",
  "slow_correct",
];
const ERROR_DOT: Record<ErrorType, string> = {
  knowledge_gap: "var(--chart-1)",
  slip: "var(--chart-3)",
  slow_correct: "var(--chart-4)",
  guess_careless: "var(--chart-5)",
};
const ERROR_ADVICE: Record<ErrorType, string> = {
  knowledge_gap: "nên ôn lại kiến thức trước khi luyện tiếp",
  slip: "bạn đã nắm khá, nên đọc kỹ đề và các phương án trước khi chọn",
  guess_careless: "nên dành thêm vài giây kiểm tra trước khi chọn",
  slow_correct: "nên luyện thêm để làm nhanh hơn khi thi thật",
};
const SHOW = 4;

type Report = AttemptReport;

/**
 * Phân tích sau bài (analytics-svc /me/attempts/{id}/report), gọn theo thứ tự người học cần:
 * điểm chính (tối đa 3 câu) → kết quả theo Part → nên làm tiếp → chi tiết câu sai (thu gọn).
 * Chủ đề ngữ pháp không trộn vào đây; xem ở trang Năng lực của tôi.
 */
export function AttemptReportBlock({
  attemptId,
  questionNumbers,
  reviewWrongHref,
  showCorrect = true,
}: {
  attemptId: string;
  /** Hiện "Đúng x/y câu" (tắt khi thẻ điểm đã ghi số câu đúng) */
  showCorrect?: boolean;
  /** id câu → số câu trong đề, để ghi "Câu 147" */
  questionNumbers: Map<string, number>;
  reviewWrongHref: string;
}) {
  const [report, setReport] = useState<Report | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [actions, setActions] = useState<NextAction[]>([]);

  useEffect(() => {
    // Gợi ý luyện lấy từ next-actions: analytics đã bỏ chủ đề không đủ câu và tính đúng số câu
    getNextActions()
      .then((r) => setActions(r.actions))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    getAttemptReport(attemptId, { signal: ctrl.signal })
      .then(setReport)
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      });
    return () => ctrl.abort();
  }, [attemptId]);

  if (failed || report === null) {
    return (
      <p className="text-center text-sm text-muted-foreground">
        {failed
          ? "Chưa tải được phân tích bài làm."
          : "Hệ thống vẫn đang phân tích bài làm. Tải lại trang sau ít phút để xem."}
      </p>
    );
  }
  if (report === undefined) {
    return (
      <p
        className="flex items-center justify-center gap-2 text-sm text-muted-foreground"
        aria-busy="true"
      >
        <Loader2 className="size-4 animate-spin" />
        Đang phân tích bài làm…
      </p>
    );
  }

  const wrong = report.errors.filter((e) => !e.is_correct);
  const practice = practiceSuggestion(report, actions);

  return (
    <div className="flex flex-col gap-6">
      <p className="-mt-3 text-center text-sm text-muted-foreground">
        {/* Đề không phải Full test đã hiện số câu đúng ở thẻ điểm → chỉ ghi tốc độ */}
        {showCorrect &&
          `Đúng ${report.summary.correct}/${report.summary.total} câu · `}
        Trung bình {Math.round(report.summary.avg_time_seconds)} giây/câu
      </p>
      <Highlights report={report} />
      <PartTable report={report} />

      <Card>
        <CardHeader>
          <CardTitle className="text-xl font-bold">Nên làm tiếp</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          {wrong.length > 0 ? (
            <Button
              size="lg"
              render={<Link href={reviewWrongHref} />}
              nativeButton={false}
            >
              Xem lại {wrong.length} câu sai
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">
              Bạn không sai câu nào trong bài này.
            </p>
          )}
          {practice && (
            <Button
              size="lg"
              variant="outline"
              render={<Link href={practice.href} />}
              nativeButton={false}
            >
              {practice.label}
            </Button>
          )}
        </CardContent>
      </Card>

      {report.errors.length > 0 && (
        <ErrorDetails report={report} questionNumbers={questionNumbers} />
      )}
    </div>
  );
}

// ---------- Điểm chính ----------

function Highlights({ report }: { report: Report }) {
  const parts = report.mastery_changes.filter(
    (c) => c.dimension_type === "part",
  );
  const best = [...parts].sort((a, b) => b.delta - a.delta)[0];
  // Part đúng ít nhất trong bài (bỏ Part có dưới 3 câu để không kết luận từ 1–2 câu)
  const attention = [...report.by_part]
    .filter((p) => p.total >= 3)
    .sort((a, b) => a.correct / a.total - b.correct / b.total)[0];
  const top = ERROR_ORDER.map((t) => ({
    type: t,
    n: report.errors.filter((e) => e.error_type === t).length,
  })).sort((a, b) => b.n - a.n)[0];

  const lines: {
    icon: typeof TrendingUp;
    tone: string;
    text: React.ReactNode;
  }[] = [];
  const weak =
    attention && attention.correct / attention.total < 0.7
      ? attention
      : undefined;
  // Đề 1 Part: "tiến bộ nhất" và "cần chú ý" thường cùng một Part → gộp thành một câu trung tính
  const samePart = best && weak && best.dimension_id === weak.dimension_id;
  if (samePart)
    lines.push({
      icon: CircleAlert,
      tone: "text-warning",
      text: (
        <>
          <b>{partLabel(weak.dimension_id)}</b>: đúng {weak.correct}/
          {weak.total} câu, năng lực {Math.round(best.before_pct)}% →{" "}
          {Math.round(best.after_pct)}%
        </>
      ),
    });
  if (!samePart && best && best.delta >= 3)
    lines.push({
      icon: TrendingUp,
      tone: "text-success",
      text: (
        <>
          Tiến bộ nhất: <b>{partLabel(best.dimension_id)}</b> (
          {Math.round(best.before_pct)}% → {Math.round(best.after_pct)}%)
        </>
      ),
    });
  if (!samePart && weak)
    lines.push({
      icon: CircleAlert,
      tone: "text-warning",
      text: (
        <>
          Cần chú ý: <b>{partLabel(weak.dimension_id)}</b>, chỉ đúng{" "}
          {weak.correct}/{weak.total} câu
        </>
      ),
    });
  if (top && top.n > 0)
    lines.push({
      icon: CircleAlert,
      tone: "text-muted-foreground",
      text: (
        <>
          Kiểu lỗi nhiều nhất: <b>{ERROR_TYPE_LABEL[top.type]}</b> ({top.n}/
          {report.errors.length} câu cần xem lại), {ERROR_ADVICE[top.type]}.
        </>
      ),
    });
  if (lines.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-bold">Điểm chính</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-3">
          {lines.map((l, i) => (
            <li key={i} className="flex gap-2.5 text-[15px]">
              <l.icon className={cn("mt-0.5 size-4.5 shrink-0", l.tone)} />
              <span>{l.text}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

// ---------- Kết quả theo Part ----------

function PartTable({ report }: { report: Report }) {
  const after = new Map(
    report.mastery_changes
      .filter((c) => c.dimension_type === "part")
      .map((c) => [c.dimension_id, c]),
  );
  const rows = [...report.by_part].sort(
    (a, b) => a.dimension_id - b.dimension_id,
  );
  if (rows.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-bold">Kết quả theo Part</CardTitle>
      </CardHeader>
      <CardContent>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="pb-2 font-semibold">Part</th>
              <th className="pb-2 text-right font-semibold">Đúng trong bài</th>
              <th className="pb-2 text-right font-semibold">
                Năng lực sau bài
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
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
        <p className="mt-3 text-xs text-muted-foreground">
          Năng lực là mức thành thạo ước lượng từ mọi bài bạn đã làm, không chỉ
          bài này; xem đầy đủ ở{" "}
          <Link
            href="/analytics"
            className="font-semibold text-foreground hover:underline"
          >
            Năng lực của tôi
          </Link>
          .
        </p>
      </CardContent>
    </Card>
  );
}

function Delta({ value }: { value: number }) {
  const rounded = Math.round(value);
  if (rounded === 0)
    return (
      <span className="w-10 text-right text-xs text-muted-foreground">±0</span>
    );
  const up = rounded > 0;
  return (
    <span
      className={cn(
        "inline-flex w-10 items-center justify-end gap-0.5 text-xs font-bold",
        up ? "text-success" : "text-destructive",
      )}
    >
      {up ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
      {Math.abs(rounded)}
    </span>
  );
}

/**
 * Bài luyện nên làm, chỉ chọn trong next-actions (chủ đề đủ câu, số câu thật): ưu tiên chủ đề / Part
 * đang sai lặp lại, rồi Part đúng ít nhất trong bài này, cuối cùng là gợi ý số 1.
 */
function practiceSuggestion(
  report: Report,
  actions: NextAction[],
): { label: string; href: string } | null {
  if (!actions.length) return null;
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

// ---------- Chi tiết câu sai (thu gọn sẵn) ----------

function ErrorDetails({
  report,
  questionNumbers,
}: {
  report: Report;
  questionNumbers: Map<string, number>;
}) {
  const [open, setOpen] = useState(false);
  const groups = ERROR_ORDER.map((t) => ({
    type: t,
    items: report.errors.filter((e) => e.error_type === t),
  })).filter((g) => g.items.length > 0);
  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="flex cursor-pointer flex-wrap items-center gap-2 text-left"
        >
          <ChevronRight
            className={cn(
              "size-5 text-muted-foreground transition-transform",
              open && "rotate-90",
            )}
          />
          <span className="font-display text-lg font-bold">
            Chi tiết từng câu cần xem lại
          </span>
          <span className="text-sm text-muted-foreground">
            ({report.errors.length} câu, chia theo kiểu lỗi)
          </span>
        </button>
        {open &&
          groups.map((g) => (
            <ErrorGroup
              key={g.type}
              type={g.type}
              items={g.items}
              questionNumbers={questionNumbers}
            />
          ))}
      </CardContent>
    </Card>
  );
}

function ErrorGroup({
  type,
  items,
  questionNumbers,
}: {
  type: ErrorType;
  items: Report["errors"];
  questionNumbers: Map<string, number>;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, SHOW);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="size-2.5 rounded-full"
          style={{ background: ERROR_DOT[type] }}
        />
        <h3 className="font-semibold">{ERROR_TYPE_LABEL[type]}</h3>
        <Badge variant="outline">{items.length} câu</Badge>
      </div>
      <ul className="flex flex-col divide-y rounded-lg border">
        {shown.map((e) => (
          <li
            key={e.question_id}
            className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2 text-sm"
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
      {items.length > SHOW && (
        <Button
          variant="link"
          className="self-start px-0"
          onClick={() => setAll(!all)}
        >
          {all ? "Thu gọn" : `Xem thêm ${items.length - SHOW} câu`}
        </Button>
      )}
    </div>
  );
}
