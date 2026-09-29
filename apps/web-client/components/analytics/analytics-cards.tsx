"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  LineChart as LineIcon,
  Repeat,
} from "lucide-react";
import {
  Area,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, RowsSkeleton } from "@/components/lexgo/empty-state";
import { ScoreTrack } from "@/components/lexgo/score-track";
import { SkillList } from "@/components/lexgo/skill-list";
import type { Loadable } from "@/components/dashboard/dashboard-cards";
import {
  ERROR_TYPE_LABEL,
  getMasteryHistory,
  getPredictionHistory,
  type ErrorProfile,
  type ErrorType,
  type Mastery,
  type MasteryHistory,
  type Prediction,
  type PredictionHistory,
} from "@/lib/analytics-api";
import { partLabel, targetedPracticeHref } from "@/lib/toeic";

const CONFIDENCE_LABEL: Record<Prediction["confidence"], string> = {
  none: "Chưa có dữ liệu",
  low: "Tin cậy thấp",
  medium: "Tin cậy trung bình",
  high: "Tin cậy cao",
};

const SERIES_COLORS = ["var(--chart-1)", "var(--chart-3)", "var(--chart-5)"];

const ERROR_COLORS: Record<ErrorType, string> = {
  knowledge_gap: "var(--chart-1)",
  slip: "var(--chart-3)",
  slow_correct: "var(--chart-4)",
  guess_careless: "var(--chart-5)",
};

const ERROR_HINT: Record<ErrorType, string> = {
  knowledge_gap:
    "Sai do chưa nắm kiến thức (làm lâu, hoặc mức thành thạo dưới 50%)",
  slip: "Sai dù đã nắm khá, tốc độ bình thường",
  slow_correct: "Đúng nhưng mất hơn 1,5 lần thời gian quen thuộc của bạn",
  guess_careless: "Sai và trả lời quá nhanh (dưới nửa thời gian quen thuộc)",
};

// ---------- Tổng quan ----------

/** Số câu, mức thành thạo chung, độ tin cậy và khoảng cách tới mục tiêu. */
export function OverviewCard({
  mastery,
  prediction,
}: {
  mastery: Loadable<Mastery>;
  prediction: Loadable<Prediction>;
}) {
  const overall = mastery?.overall;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-bold">Tổng quan</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {mastery === undefined ? (
          <RowsSkeleton rows={3} />
        ) : !overall ? (
          <p className="text-sm text-muted-foreground">Bạn chưa làm câu nào.</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-4">
              <Stat
                label="Câu đã làm"
                value={overall.n_answers.toLocaleString("vi-VN")}
              />
              <Stat
                label="Thành thạo chung"
                value={`${Math.round(overall.mastery_pct)}%`}
              />
            </dl>
            {prediction && prediction.confidence !== "none" && (
              <Badge variant="outline" className="self-start">
                {CONFIDENCE_LABEL[prediction.confidence]} ·{" "}
                {prediction.n_answers} câu
              </Badge>
            )}
            {prediction?.target_score ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm">
                  {prediction.gap_to_target && prediction.gap_to_target > 0 ? (
                    <>
                      Còn thiếu <b>{prediction.gap_to_target}</b> điểm tới mục
                      tiêu <b>{prediction.target_score}</b>.
                    </>
                  ) : (
                    <>
                      Dự đoán đã chạm mục tiêu <b>{prediction.target_score}</b>.
                    </>
                  )}
                </p>
                <ScoreTrack
                  current={prediction.total?.point}
                  target={prediction.target_score}
                />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Chưa đặt mục tiêu điểm.{" "}
                <Link
                  href="/goal-setting"
                  className="font-semibold text-foreground hover:underline"
                >
                  Đặt mục tiêu
                </Link>{" "}
                để xem còn thiếu bao nhiêu.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-display text-3xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}

// ---------- Năng lực theo Part ----------

export function PartMasteryCard({ data }: { data: Loadable<Mastery> }) {
  const byId = new Map((data?.parts ?? []).map((p) => [p.dimension_id, p]));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-bold">Năng lực theo Part</CardTitle>
        <CardDescription>
          Mức thành thạo ước lượng từ các câu bạn đã làm; số bên phải là thay
          đổi trong 7 ngày.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {data === undefined ? (
          <RowsSkeleton rows={7} />
        ) : !data?.parts.length ? (
          <EmptyState icon={BarChart3} message="Chưa có dữ liệu theo Part." />
        ) : (
          <>
            <SkillList
              rows={[1, 2, 3, 4, 5, 6, 7]
                .filter((id) => byId.has(id))
                .map((id) => {
                  const p = byId.get(id)!;
                  return {
                    id: `p${id}`,
                    name: partLabel(id),
                    value: p.mastery_pct,
                    trend: p.trend_7d,
                    href: targetedPracticeHref({
                      type: "part",
                      id,
                      name: `Part ${id}`,
                    }),
                  };
                })}
            />
            {[1, 2, 3, 4, 5, 6, 7].some((id) => !byId.has(id)) && (
              <p className="text-xs text-muted-foreground">
                Chưa làm:{" "}
                {[1, 2, 3, 4, 5, 6, 7]
                  .filter((id) => !byId.has(id))
                  .map((id) => `Part ${id}`)
                  .join(", ")}
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ---------- Xu hướng ----------

type Dim = "part" | "grammar_topic";
type TrendTab = "score" | Dim;

const TREND_HINT: Record<TrendTab, string> = {
  score: "Điểm dự đoán sau mỗi bài, dải mờ là khoảng tin cậy.",
  part: "Mức thành thạo sau mỗi bài của 3 Part yếu nhất.",
  grammar_topic: "Mức thành thạo sau mỗi bài của 3 chủ đề yếu nhất.",
};

/** Tiến bộ 30 ngày: điểm dự đoán (C9) hoặc mastery của 3 chiều yếu nhất do API chọn. */
export function TrendCard({ target }: { target?: number | null }) {
  const [tab, setTab] = useState<TrendTab>("score");
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <CardTitle className="text-xl font-bold">Tiến bộ 30 ngày</CardTitle>
          <CardDescription>{TREND_HINT[tab]}</CardDescription>
        </div>
        <Tabs value={tab} onValueChange={(v) => setTab(v as TrendTab)}>
          <TabsList>
            <TabsTrigger value="score">Điểm dự đoán</TabsTrigger>
            <TabsTrigger value="part">Part</TabsTrigger>
            <TabsTrigger value="grammar_topic">Chủ đề</TabsTrigger>
          </TabsList>
        </Tabs>
      </CardHeader>
      <CardContent>
        {tab === "score" ? (
          <ScoreTrend target={target} />
        ) : (
          <MasteryTrend dim={tab} />
        )}
      </CardContent>
    </Card>
  );
}

const dateTick = (t: number) =>
  new Date(t).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
const AXIS_TICK = { fontSize: 12, fill: "var(--muted-foreground)" };

/** Điểm dự đoán tổng theo thời gian + dải khoảng tin cậy + đường mục tiêu. */
function ScoreTrend({ target }: { target?: number | null }) {
  const [data, setData] = useState<Loadable<PredictionHistory>>(undefined);
  useEffect(() => {
    getPredictionHistory(30)
      .then(setData)
      .catch(() => setData(null));
  }, []);

  if (data === undefined) {
    return (
      <div
        className="h-64 animate-pulse rounded-lg bg-muted"
        aria-busy="true"
        aria-label="Đang tải"
      />
    );
  }
  // Bài mới làm một kỹ năng thì chưa có điểm tổng → bỏ qua
  const points = (data?.points ?? [])
    .filter((p) => p.total)
    .map((p) => ({
      t: new Date(p.t).getTime(),
      v: p.total!.point,
      band: [p.total!.low, p.total!.high],
    }));
  if (points.length < 2) {
    return (
      <EmptyState
        icon={LineIcon}
        message="Cần ít nhất hai bài có cả phần Nghe và Đọc để thấy xu hướng điểm. Làm thêm bài nhé."
      />
    );
  }
  const values = points.flatMap((p) => p.band).concat(target ? [target] : []);
  const lo = Math.max(10, Math.floor((Math.min(...values) - 30) / 50) * 50);
  const hi = Math.min(990, Math.ceil((Math.max(...values) + 30) / 50) * 50);
  const first = points[0].v;
  const last = points[points.length - 1].v;

  return (
    <>
      <div
        className="h-64"
        role="img"
        aria-label={`Điểm dự đoán từ ${first} lên ${last}${target ? `, mục tiêu ${target}` : ""}`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={points}
            margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="var(--border)"
              vertical={false}
            />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              tickFormatter={dateTick}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              domain={[lo, hi]}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
            />
            <Tooltip
              labelFormatter={(t) =>
                new Date(Number(t)).toLocaleDateString("vi-VN")
              }
              formatter={(v, n) =>
                Array.isArray(v)
                  ? [`${v[0]} – ${v[1]}`, "Khoảng tin cậy"]
                  : [v, String(n)]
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
              fill="var(--chart-1)"
              fillOpacity={0.15}
              isAnimationActive={false}
            />
            {target && (
              <ReferenceLine
                y={target}
                stroke="var(--foreground)"
                strokeDasharray="6 4"
                label={{
                  value: `Mục tiêu ${target}`,
                  position: "insideTopRight",
                  fontSize: 12,
                  fill: "var(--foreground)",
                }}
              />
            )}
            <Line
              dataKey="v"
              name="Điểm dự đoán"
              stroke="var(--chart-1)"
              strokeWidth={2.5}
              dot={{ r: 3 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-3 text-xs font-semibold">
        {first} → {last}{" "}
        <span className={last >= first ? "text-success" : "text-destructive"}>
          ({last >= first ? "+" : ""}
          {last - first})
        </span>
        <span className="font-normal text-muted-foreground">
          {" "}
          · không phải điểm chính thức của ETS
        </span>
      </p>
    </>
  );
}

function MasteryTrend({ dim }: { dim: Dim }) {
  const [data, setData] = useState<Record<Dim, Loadable<MasteryHistory>>>({
    part: undefined,
    grammar_topic: undefined,
  });

  useEffect(() => {
    if (data[dim] !== undefined) return;
    getMasteryHistory(dim, { days: 30 })
      .then((h) => setData((d) => ({ ...d, [dim]: h })))
      .catch(() => setData((d) => ({ ...d, [dim]: null })));
  }, [dim, data]);

  const history = data[dim];
  const series = history?.series ?? [];
  const name = (s: MasteryHistory["series"][number]) =>
    dim === "part" ? partLabel(s.dimension_id) : s.name;

  return (
    <>
      {history === undefined ? (
        <div
          className="h-64 animate-pulse rounded-lg bg-muted"
          aria-busy="true"
          aria-label="Đang tải"
        />
      ) : series.every((x) => x.points.length < 2) ? (
        <EmptyState
          icon={LineIcon}
          message={
            series.length === 0
              ? "Cần làm ít nhất một bài để thấy xu hướng."
              : "Mỗi phần mới có một bài làm. Làm thêm bài để thấy mức thành thạo thay đổi thế nào."
          }
        />
      ) : (
        <>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--border)"
                  vertical={false}
                />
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
                  tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  labelFormatter={(t) =>
                    new Date(Number(t)).toLocaleDateString("vi-VN")
                  }
                  formatter={(v, n) => [`${Math.round(Number(v))}%`, n]}
                  contentStyle={{
                    borderRadius: 8,
                    borderColor: "var(--border)",
                    fontSize: 13,
                  }}
                />
                {series.map((s, i) => (
                  <Line
                    key={s.dimension_id}
                    name={name(s)}
                    data={s.points.map((p) => ({
                      t: new Date(p.t).getTime(),
                      v: p.mastery_pct,
                    }))}
                    dataKey="v"
                    stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-xs font-semibold">
            {series.map((s, i) => {
              const first = s.points[0]?.mastery_pct ?? 0;
              const last = s.points[s.points.length - 1]?.mastery_pct ?? 0;
              const delta = Math.round(last - first);
              return (
                <span
                  key={s.dimension_id}
                  className="flex items-center gap-1.5"
                >
                  <span
                    className="size-2.5 rounded-full"
                    style={{
                      background: SERIES_COLORS[i % SERIES_COLORS.length],
                    }}
                  />
                  {name(s)}
                  {s.points.length > 1 && (
                    <span
                      className={
                        delta >= 0 ? "text-success" : "text-destructive"
                      }
                    >
                      {delta >= 0 ? "+" : ""}
                      {delta}
                    </span>
                  )}
                </span>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

// ---------- Kiểu lỗi ----------

export function ErrorProfileCard({ data }: { data: Loadable<ErrorProfile> }) {
  const types = Object.keys(ERROR_TYPE_LABEL) as ErrorType[];
  const slices = data
    ? types
        .map((t) => ({ type: t, value: data.distribution[t] ?? 0 }))
        .filter((s) => s.value > 0)
        .sort((a, b) => b.value - a.value)
    : [];
  // Part có nhiều lỗi "hổng kiến thức" nhất: gợi ý cụ thể nhất để hành động
  const worstPart = data?.by_part.length
    ? [...data.by_part].sort((a, b) => b.knowledge_gap - a.knowledge_gap)[0]
    : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-bold">Kiểu lỗi</CardTitle>
        <CardDescription>
          {data
            ? `${data.total_errors} câu sai hoặc làm chậm trong ${data.days} ngày qua.`
            : "Trong 30 ngày qua."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {data === undefined ? (
          <RowsSkeleton rows={4} />
        ) : !data || data.total_errors === 0 ? (
          <EmptyState
            icon={AlertTriangle}
            message="Chưa có lỗi nào để phân tích trong 30 ngày qua."
          />
        ) : (
          <div className="flex flex-col gap-5">
            <div className="grid items-center gap-6 sm:grid-cols-[160px_minmax(0,1fr)]">
              <div className="relative mx-auto size-40">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={slices}
                      dataKey="value"
                      nameKey="type"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={2}
                      stroke="none"
                      isAnimationActive={false}
                    >
                      {slices.map((s) => (
                        <Cell key={s.type} fill={ERROR_COLORS[s.type]} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <span className="absolute inset-0 grid place-items-center text-center">
                  <span>
                    <b className="block font-display text-2xl tabular-nums">
                      {data.total_errors}
                    </b>
                    <span className="text-xs text-muted-foreground">câu</span>
                  </span>
                </span>
              </div>
              <ul className="flex flex-col gap-3">
                {slices.map((s) => (
                  <li key={s.type} className="flex gap-2.5">
                    <span
                      className="mt-1.5 size-2.5 shrink-0 rounded-full"
                      style={{ background: ERROR_COLORS[s.type] }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2 text-sm font-semibold">
                        {ERROR_TYPE_LABEL[s.type]}
                        <span className="tabular-nums">
                          {Math.round(s.value * 100)}%
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {ERROR_HINT[s.type]}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            {worstPart && worstPart.knowledge_gap > 0 && (
              <p className="rounded-lg bg-muted px-3 py-2 text-sm">
                Hổng kiến thức tập trung ở{" "}
                <b>{partLabel(worstPart.dimension_id)}</b> (
                {worstPart.knowledge_gap} câu).
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ---------- Chủ đề ngữ pháp ----------

export function GrammarCard({
  mastery,
  errors,
}: {
  mastery: Loadable<Mastery>;
  errors: Loadable<ErrorProfile>;
}) {
  const recurring = new Map(
    (errors?.recurring ?? []).map((r) => [r.name, r.wrong_in_last_10]),
  );
  const rows = [...(mastery?.grammar_topics ?? [])].sort(
    (a, b) => a.mastery_pct - b.mastery_pct,
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-bold">Chủ đề ngữ pháp</CardTitle>
        <CardDescription>
          Từ các câu Part 5 và Part 6 bạn đã làm; bấm vào chủ đề để luyện riêng.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {mastery === undefined ? (
          <RowsSkeleton rows={4} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            message="Chưa có dữ liệu ngữ pháp. Làm vài câu Part 5 để hệ thống ước lượng."
            action={
              <Button
                variant="outline"
                render={<Link href="/practice/reading" />}
                nativeButton={false}
              >
                Luyện Reading
              </Button>
            }
          />
        ) : (
          <>
            <SkillList
              rows={rows.map((g) => ({
                id: `g${g.dimension_id}`,
                name: g.name,
                value: g.mastery_pct,
                trend: g.trend_7d,
                href: targetedPracticeHref({
                  type: "grammar",
                  id: g.dimension_id,
                  name: g.name,
                }),
              }))}
              showLegend={false}
            />
            {recurring.size > 0 && (
              <div className="flex flex-col gap-2 border-t pt-4">
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  <Repeat className="size-4 text-destructive" />
                  Lỗi lặp lại
                </span>
                <div className="flex flex-wrap gap-2">
                  {[...recurring].map(([name, n]) => (
                    <Badge key={name} variant="outline">
                      {name}: sai {n}/10 câu gần nhất
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
