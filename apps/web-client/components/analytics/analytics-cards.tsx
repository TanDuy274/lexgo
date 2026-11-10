"use client";

import Link from "next/link";
import { useState } from "react";
import { BarChart3 } from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, RowsSkeleton } from "@/components/lexgo/empty-state";
import type { Loadable } from "@/components/dashboard/dashboard-cards";
import type {
  ErrorProfile,
  ErrorType,
  Mastery,
  MasteryDim,
  Prediction,
  PredictionHistory,
  Strengths,
} from "@/lib/analytics-api";
import type { LearningPath } from "@/lib/learning-path-api";
import { partLabel, targetedPracticeHref, targetType } from "@/lib/toeic";
import { cn } from "@/lib/utils";

/**
 * Trang Năng lực v2 (artboard InsightsV2 trên canvas): mỗi khối trả lời một câu hỏi, ít khung, một điểm nhấn.
 * Số liệu từ analytics-svc `/me/*` (docs/api-contracts/analytics-v2.md, C9 trong adaptive-path.md).
 */

const WEAK = 50;

// ---------- Dự đoán điểm ----------

type ScorePoint = { t: number; v: number; band: [number, number] };

/** Bài mới làm một kỹ năng thì chưa có điểm tổng → bỏ qua. */
export function scorePoints(
  history: Loadable<PredictionHistory>,
): ScorePoint[] {
  return (history?.points ?? [])
    .filter((p) => p.total)
    .map((p) => ({
      t: new Date(p.t).getTime(),
      v: p.total!.point,
      band: [p.total!.low, p.total!.high],
    }));
}

export function ScoreHero({
  prediction,
  history,
  historyDays,
  target,
}: {
  prediction: Loadable<Prediction>;
  history: Loadable<PredictionHistory>;
  /** Số ngày mà `history` bao phủ (trang có thể nới ra khi 30 ngày gần nhất quá ít bài). */
  historyDays: number;
  target: number | null;
}) {
  if (prediction === undefined) {
    return (
      <Card>
        <CardContent
          className="flex flex-col gap-4"
          aria-busy="true"
          aria-label="Đang tải"
        >
          <Skeleton className="h-14 w-48" />
          <Skeleton className="h-48 w-full" />
        </CardContent>
      </Card>
    );
  }
  if (!prediction || (!prediction.listening && !prediction.reading)) {
    return (
      <Card>
        <CardContent>
          <EmptyState
            icon={BarChart3}
            message="Chưa đủ dữ liệu để dự đoán điểm. Làm một bài Full Test hoặc vài bài luyện để hệ thống ước lượng trình độ của bạn."
            action={
              <Button
                variant="outline"
                render={<Link href="/practice/full-test" />}
                nativeButton={false}
              >
                Làm Full Test
              </Button>
            }
          />
        </CardContent>
      </Card>
    );
  }

  const total = prediction.total?.point;
  const points = scorePoints(history);
  const delta =
    points.length > 1 ? points[points.length - 1].v - points[0].v : null;
  const gap = total != null && target ? target - total : null;

  return (
    <Card>
      <CardContent className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="flex flex-col gap-1">
            <span className="text-sm font-semibold text-muted-foreground">
              Dự đoán điểm TOEIC
            </span>
            {total != null ? (
              <div className="flex flex-wrap items-baseline gap-4">
                <span className="text-[56px] leading-[60px] font-extrabold text-primary">
                  {total}
                </span>
                {gap != null &&
                  (gap > 0 ? (
                    <span className="font-semibold">
                      Còn {gap} điểm tới mục tiêu {target}
                    </span>
                  ) : (
                    <span className="font-semibold text-success">
                      Đã chạm mục tiêu {target}
                    </span>
                  ))}
              </div>
            ) : (
              <p className="max-w-md text-sm">
                Làm cả phần Nghe và phần Đọc để có điểm tổng.
              </p>
            )}
          </div>
          <dl className="flex gap-8 text-sm">
            <Stat label="Listening" value={prediction.listening?.point} />
            <Stat label="Reading" value={prediction.reading?.point} />
            {delta != null && (
              <Stat
                label={`${historyDays} ngày qua`}
                value={`${delta >= 0 ? "+" : ""}${delta}`}
                className={delta >= 0 ? "text-success" : "text-destructive"}
              />
            )}
          </dl>
        </div>
        {history === undefined ? (
          <Skeleton className="h-48 w-full" />
        ) : points.length > 1 ? (
          <ScoreChart points={points} target={target} />
        ) : null}
      </CardContent>
    </Card>
  );
}

function Stat({
  label,
  value,
  className,
}: {
  label: string;
  value?: number | string;
  className?: string;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("text-[22px] leading-7 font-bold", className)}>
        {value ?? "—"}
      </dd>
    </div>
  );
}

const AXIS_TICK = { fontSize: 12, fill: "var(--muted-foreground)" };
const FEW_POINTS = 15;

/** Một đường (điểm dự đoán), dải mờ = khoảng tin cậy, vạch đứt = mục tiêu. */
function ScoreChart({
  points,
  target,
}: {
  points: ScorePoint[];
  target: number | null;
}) {
  const values = points.flatMap((p) => p.band).concat(target ? [target] : []);
  const lo = Math.max(10, Math.floor((Math.min(...values) - 20) / 50) * 50);
  const hi = Math.min(990, Math.ceil((Math.max(...values) + 20) / 50) * 50);
  // Vạch tròn theo bước 50 (100 khi khoảng rộng) thay vì để recharts chia đều ra 615 / 680 / 745
  const step = hi - lo > 300 ? 100 : 50;
  const ticks: number[] = [];
  for (let y = Math.ceil(lo / step) * step; y <= hi; y += step) ticks.push(y);
  const first = points[0].v;
  const last = points[points.length - 1].v;
  return (
    <div
      className="h-52"
      role="img"
      aria-label={`Điểm dự đoán từ ${first} lên ${last}${target ? `, mục tiêu ${target}` : ""}`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={points}
          margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
        >
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(t) =>
              new Date(t).toLocaleDateString("vi-VN", {
                day: "2-digit",
                month: "2-digit",
              })
            }
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            domain={[lo, hi]}
            ticks={ticks}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
          />
          <Tooltip
            labelFormatter={(t) =>
              new Date(Number(t)).toLocaleDateString("vi-VN")
            }
            formatter={(v) =>
              Array.isArray(v)
                ? [`${v[0]} – ${v[1]}`, "Khoảng"]
                : [v, "Dự đoán"]
            }
            contentStyle={{
              borderRadius: 8,
              borderColor: "var(--border)",
              fontSize: 13,
            }}
          />
          <Area
            dataKey="band"
            stroke="none"
            fill="var(--primary)"
            fillOpacity={0.1}
            isAnimationActive={false}
          />
          {target && (
            <ReferenceLine
              y={target}
              stroke="var(--muted-foreground)"
              strokeWidth={1.5}
              strokeDasharray="6 4"
              label={{
                value: `Mục tiêu ${target}`,
                position: "insideTopLeft",
                fontSize: 12,
                fontWeight: 600,
                fill: "var(--muted-foreground)",
              }}
            />
          )}
          <Line
            dataKey="v"
            stroke="var(--primary)"
            strokeWidth={2}
            // Ít bài thì chấm từng lần đo, để vài điểm không trông như một đường liền
            dot={
              points.length <= FEW_POINTS
                ? { r: 3.5, fill: "var(--primary)", strokeWidth: 0 }
                : false
            }
            activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------- Kỹ năng ----------

type Dim = "part" | "grammar_topic" | "listening_format";
/** Chủ đề ít câu thì % chưa đáng tin → ghi chú thay vì để người học đọc như số chắc chắn */
const FEW_ANSWERS = 10;

export function SkillsSection({ mastery }: { mastery: Loadable<Mastery> }) {
  const [dim, setDim] = useState<Dim>("part");
  const rows: MasteryDim[] =
    dim === "part"
      ? [...(mastery?.parts ?? [])].sort(
          (a, b) => a.dimension_id - b.dimension_id,
        )
      : [
          ...((dim === "grammar_topic"
            ? mastery?.grammar_topics
            : mastery?.listening_formats) ?? []),
        ].sort((a, b) => a.mastery_pct - b.mastery_pct);

  return (
    <section className="flex flex-col gap-4" aria-labelledby="skills-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="skills-title" className="text-xl font-bold">
          Kỹ năng
        </h2>
        <Tabs value={dim} onValueChange={(v) => setDim(v as Dim)}>
          <TabsList>
            <TabsTrigger value="part">Theo Part</TabsTrigger>
            <TabsTrigger value="grammar_topic">
              Theo chủ đề ngữ pháp
            </TabsTrigger>
            <TabsTrigger value="listening_format">
              Nghe theo dạng câu
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {mastery === undefined ? (
        <RowsSkeleton rows={7} />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {dim === "part"
            ? "Chưa có dữ liệu theo Part."
            : dim === "grammar_topic"
              ? "Chưa có câu nào được gắn chủ đề ngữ pháp."
              : "Chưa có câu nghe (Part 1–4) nào được gắn dạng câu."}
        </p>
      ) : (
        <>
          <ul className="flex flex-col">
            {rows.map((r) => {
              const name = dim === "part" ? partLabel(r.dimension_id) : r.name;
              const weak = r.mastery_pct < WEAK;
              return (
                <li key={r.dimension_id}>
                  <Link
                    href={targetedPracticeHref({
                      type: targetType(dim),
                      id: r.dimension_id,
                      name: dim === "part" ? `Part ${r.dimension_id}` : r.name,
                    })}
                    className="grid min-h-12 grid-cols-[minmax(0,15rem)_minmax(0,1fr)_3.5rem_4rem] items-center gap-5 border-b text-sm hover:bg-muted/40"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-semibold">{name}</span>
                      {r.n_answers < FEW_ANSWERS && (
                        <span className="text-xs text-muted-foreground">
                          mới {r.n_answers} câu
                        </span>
                      )}
                    </span>
                    <span
                      className="h-1.5 overflow-hidden rounded-full bg-muted"
                      role="img"
                      aria-label={`${name}: ${Math.round(r.mastery_pct)}%${weak ? ", nên ưu tiên" : ""}`}
                    >
                      <span
                        className={cn(
                          "block h-full rounded-full",
                          weak ? "bg-warning" : "bg-primary",
                        )}
                        style={{ width: `${Math.min(100, r.mastery_pct)}%` }}
                      />
                    </span>
                    <b className="text-right">{Math.round(r.mastery_pct)}%</b>
                    <span className="text-right text-xs text-muted-foreground">
                      {r.trend_7d == null
                        ? ""
                        : `${r.trend_7d >= 0 ? "+" : ""}${Math.round(r.trend_7d)}`}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-muted-foreground">
            Thanh cam: dưới {WEAK}%, nên ưu tiên · số bên phải: tăng/giảm bao
            nhiêu điểm % so với 7 ngày trước · bấm để luyện
          </p>
        </>
      )}
    </section>
  );
}

// ---------- Vì sao mất điểm ----------

const LOSS_ORDER: ErrorType[] = [
  "knowledge_gap",
  "slip",
  "slow_correct",
  "guess_careless",
];
const LOSS_COLOR: Record<ErrorType, string> = {
  knowledge_gap: "bg-primary",
  slip: "bg-chart-3",
  slow_correct: "bg-muted-foreground/50",
  guess_careless: "bg-border",
};
/** Cách nói với người học, thay cho tên loại lỗi của mô hình */
const LOSS_PHRASE: Record<ErrorType, string> = {
  knowledge_gap: "do chưa nắm kiến thức",
  slip: "lỡ sai ở phần đã khá",
  slow_correct: "đúng nhưng làm chậm",
  guess_careless: "làm quá nhanh, đoán",
};
/** Nhãn ngắn cho chú thích màu */
const LOSS_LABEL: Record<ErrorType, string> = {
  knowledge_gap: "Chưa nắm kiến thức",
  slip: "Lỡ sai phần đã khá",
  slow_correct: "Đúng nhưng chậm",
  guess_careless: "Làm quá nhanh, đoán",
};

export function LossSummary({ errors }: { errors: Loadable<ErrorProfile> }) {
  const shares = LOSS_ORDER.map((k) => ({
    k,
    v: errors?.distribution[k] ?? 0,
  })).filter((s) => s.v > 0);
  const top = [...shares].sort((a, b) => b.v - a.v).slice(0, 2);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="loss-title">
      <h2 id="loss-title" className="text-xl font-bold">
        Vì sao bạn mất điểm
      </h2>
      {errors === undefined ? (
        <Skeleton className="h-16 w-full" />
      ) : !errors || errors.total_errors === 0 || !top.length ? (
        <p className="text-sm text-muted-foreground">
          Chưa có câu sai nào trong 30 ngày qua.
        </p>
      ) : (
        <>
          <div
            className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
            aria-hidden="true"
          >
            {shares.map((s) => (
              <span
                key={s.k}
                className={LOSS_COLOR[s.k]}
                style={{ width: pct(s.v) }}
              />
            ))}
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {shares.map((s) => (
              <li key={s.k} className="flex items-center gap-1.5">
                <span
                  className={cn(
                    "size-2.5 shrink-0 rounded-full",
                    LOSS_COLOR[s.k],
                  )}
                  aria-hidden="true"
                />
                <span>
                  {LOSS_LABEL[s.k]}{" "}
                  <b className="text-foreground">{pct(s.v)}</b>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-sm leading-6">
            <b>
              {pct(top[0].v)} {LOSS_PHRASE[top[0].k]}
            </b>
            {top[1] && (
              <>
                , {pct(top[1].v)} {LOSS_PHRASE[top[1].k]}
              </>
            )}
            .{" "}
            <span className="text-muted-foreground">
              {errors.total_errors} câu sai hoặc làm chậm trong 30 ngày.
            </span>
          </p>
        </>
      )}
    </section>
  );
}

// ---------- Điểm mạnh ----------

/** Điểm mạnh đã chắc chắn (analytics `/me/strengths`: đủ câu, sai số nhỏ, mastery cao). */
export function StrengthsSummary({
  strengths,
}: {
  strengths: Loadable<Strengths>;
}) {
  const items = strengths?.strengths.slice(0, 4) ?? [];
  return (
    <section className="flex flex-col gap-3" aria-labelledby="strengths-title">
      <h2 id="strengths-title" className="text-xl font-bold">
        Điểm mạnh
      </h2>
      {strengths === undefined ? (
        <Skeleton className="h-16 w-full" />
      ) : !items.length ? (
        <p className="text-sm text-muted-foreground">
          Chưa đủ dữ liệu để khẳng định điểm mạnh
          {strengths
            ? ` (cần ≥ ${strengths.rule.min_answers} câu ở một kỹ năng / chủ điểm, đạt ≥ ${strengths.rule.min_mastery_pct}%)`
            : ""}
          .
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((s) => (
            <li
              key={`${s.dimension_type}-${s.dimension_id}`}
              className="flex items-center justify-between gap-3 text-sm"
            >
              <span className="min-w-0 truncate">{s.name}</span>
              <span className="shrink-0 text-muted-foreground">
                <b className="text-foreground">{Math.round(s.mastery_pct)}%</b>
                {" · "}
                {s.n_answers} câu
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- Đang luyện ----------

/** Thay cho các thẻ "Học gì tiếp": việc nên làm tiếp nằm ở lộ trình. */
export function CurrentStage({ path }: { path: Loadable<LearningPath> }) {
  const stage = path?.modules.find((m) => m.status === "in_progress");
  const task = stage?.tasks.find(
    (t) => t.status !== "completed" && t.taskType === "targeted_practice",
  );
  return (
    <section className="flex flex-col gap-3" aria-labelledby="stage-title">
      <h2 id="stage-title" className="text-xl font-bold">
        Đang luyện
      </h2>
      {path === undefined ? (
        <Skeleton className="h-16 w-full" />
      ) : path?.status === "completed" ? (
        <>
          <p className="text-sm leading-6">
            Bạn đã <b>hoàn thành lộ trình</b> ({path.modules.length} chặng). Lập
            lộ trình tiếp theo để luyện tiếp từ năng lực mới nhất.
          </p>
          <div>
            <Button
              variant="outline"
              size="lg"
              render={<Link href="/journey" />}
              nativeButton={false}
            >
              Mở lộ trình
            </Button>
          </div>
        </>
      ) : stage ? (
        <>
          <p className="text-sm leading-6">
            Chặng {path!.modules.indexOf(stage) + 1} của lộ trình:{" "}
            <b>{stage.title}</b>
            {task?.baselineMasteryPct != null &&
              task.targetMasteryPct != null && (
                <span className="text-muted-foreground">
                  {" "}
                  ({Math.round(task.baselineMasteryPct)}%, mục tiêu{" "}
                  {Math.round(task.targetMasteryPct)}%)
                </span>
              )}
            .
          </p>
          <div>
            <Button
              variant="outline"
              size="lg"
              render={<Link href="/journey" />}
              nativeButton={false}
            >
              Mở lộ trình
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Bạn chưa có lộ trình. Đặt mục tiêu để hệ thống dựng lộ trình.
          </p>
          <div>
            <Button
              variant="outline"
              size="lg"
              render={<Link href="/journey" />}
              nativeButton={false}
            >
              Xem lộ trình
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
