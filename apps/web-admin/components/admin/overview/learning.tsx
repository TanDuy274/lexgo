"use client";

import Link from "next/link";
import { useState } from "react";
import { BarChart3, Headphones, BookOpenText, Table2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ColumnChart, Delta, Legend, Meter, type Column } from "./charts";
import {
  AI_PARTS,
  LISTENING_PARTS,
  PART_NAMES,
  WEAK,
  dayLabel,
  nf,
  type LearnerOverview,
  type Source,
} from "./data";
import { Empty, Loaded, Panel } from "./panel";

const MODE_LABEL: Record<string, string> = { exam: "Thi thử", practice: "Luyện tập", review: "Ôn lại", unknown: "Khác" };

// ---------- Hoạt động theo ngày ----------

export function ActivityPanel({ source, days, className }: { source: Source<LearnerOverview>; days: number; className?: string }) {
  const [table, setTable] = useState(false);
  return (
    <Panel
      title="Hoạt động học tập"
      description={`Bài nộp mỗi ngày trong ${days} ngày gần nhất`}
      className={className}
      action={
        <Button variant="ghost" size="sm" onClick={() => setTable((t) => !t)} aria-pressed={table}>
          {table ? <BarChart3 /> : <Table2 />}
          {table ? "Biểu đồ" : "Bảng"}
        </Button>
      }
    >
      <Loaded source={source} service="analytics-svc" skeleton="h-64">
        {(d) => {
          const every = Math.ceil(d.daily.length / 7);
          const cols: Column[] = d.daily.map((x, i) => ({
            key: x.date,
            value: x.attempts,
            title: i === d.daily.length - 1 ? `Hôm nay (${dayLabel(x.date)})` : dayLabel(x.date),
            tick: i === d.daily.length - 1 ? "Hôm nay" : (d.daily.length - 1 - i) % every === 0 && i < d.daily.length - every / 2 ? dayLabel(x.date) : undefined,
            rows: [
              { label: "Học viên", value: nf(x.learners) },
              { label: "Câu trả lời", value: nf(x.answers) },
              { label: "Tỉ lệ đúng", value: x.accuracy_pct == null ? "—" : `${nf(x.accuracy_pct, 1)}%` },
            ],
          }));
          return (
            <>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <span className="flex items-baseline gap-2">
                    <b className="font-sans text-5xl leading-none font-bold tracking-tight">{nf(d.period.attempts)}</b>
                    <span className="text-sm text-muted-foreground">bài nộp</span>
                  </span>
                  <Delta current={d.period.attempts} previous={d.period.previous.attempts} period={`${days} ngày trước`} />
                </div>
                <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                  <Fact label="Câu trả lời" value={nf(d.period.answers)} />
                  {d.by_mode.map((m) => (
                    <Fact key={m.mode} label={MODE_LABEL[m.mode] ?? m.mode} value={`${nf(m.attempts)} bài`} />
                  ))}
                </dl>
              </div>
              {d.period.attempts === 0 && d.attempts_total === 0 ? (
                <Empty>Chưa có học viên nào nộp bài. Số liệu sẽ hiện ở đây sau bài nộp đầu tiên.</Empty>
              ) : table ? (
                <div className="max-h-64 overflow-y-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 text-left font-semibold">Ngày</th>
                        <th className="px-3 py-2 text-right font-semibold">Bài nộp</th>
                        <th className="px-3 py-2 text-right font-semibold">Học viên</th>
                        <th className="px-3 py-2 text-right font-semibold">Câu trả lời</th>
                        <th className="px-3 py-2 text-right font-semibold">Tỉ lệ đúng</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {[...d.daily].reverse().map((x) => (
                        <tr key={x.date} className="border-t">
                          <td className="px-3 py-1.5">{dayLabel(x.date)}</td>
                          <td className="px-3 py-1.5 text-right font-semibold">{nf(x.attempts)}</td>
                          <td className="px-3 py-1.5 text-right">{nf(x.learners)}</td>
                          <td className="px-3 py-1.5 text-right">{nf(x.answers)}</td>
                          <td className="px-3 py-1.5 text-right">{x.accuracy_pct == null ? "—" : `${nf(x.accuracy_pct, 1)}%`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ColumnChart data={cols} unit="bài nộp" height={220} label={`Bài nộp mỗi ngày, ${days} ngày gần nhất`} />
              )}
            </>
          );
        }}
      </Loaded>
    </Panel>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

// ---------- Phân bố điểm dự đoán ----------

export function PredictionPanel({ source }: { source: Source<LearnerOverview> }) {
  return (
    <Panel title="Điểm dự đoán" description="Phân bố điểm TOEIC dự đoán của học viên (thang 10–990)">
      <Loaded source={source} service="analytics-svc" skeleton="h-56">
        {({ prediction: p }) =>
          !p.n_learners ? (
            <Empty>Chưa học viên nào làm đủ câu để dự đoán điểm.</Empty>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
                <div className="flex flex-col">
                  <span className="text-xs text-muted-foreground">Trung bình</span>
                  <b className="text-3xl leading-9 font-bold">{p.avg_total ?? "—"}</b>
                </div>
                <dl className="flex gap-5 pb-1 text-sm">
                  <div className="flex items-center gap-1.5">
                    <Headphones className="size-4 text-muted-foreground" aria-hidden />
                    <dt className="text-muted-foreground">Nghe</dt>
                    <dd className="font-semibold">{p.avg_listening ?? "—"}</dd>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <BookOpenText className="size-4 text-muted-foreground" aria-hidden />
                    <dt className="text-muted-foreground">Đọc</dt>
                    <dd className="font-semibold">{p.avg_reading ?? "—"}</dd>
                  </div>
                </dl>
              </div>
              <ColumnChart
                data={p.distribution.map((b) => ({
                  key: String(b.from),
                  value: b.learners,
                  title: `${b.from}–${b.to} điểm`,
                  tick: b.from % 200 === 0 ? String(b.from) : undefined,
                }))}
                unit="học viên"
                caps="all"
                height={150}
                label="Số học viên theo khoảng điểm dự đoán, mỗi cột 100 điểm"
              />
              <p className="text-xs text-muted-foreground">Tính trên {p.n_learners} học viên đủ dữ liệu.</p>
            </>
          )
        }
      </Loaded>
    </Panel>
  );
}

// ---------- Năng lực theo Part ----------

export function MasteryPanel({ source }: { source: Source<LearnerOverview> }) {
  return (
    <Panel title="Năng lực theo Part" description="Mức thành thạo trung bình của học viên ở từng Part">
      <Loaded source={source} service="analytics-svc" skeleton="h-72">
        {(d) => {
          if (!d.parts.length) return <Empty>Chưa có học viên nào làm bài.</Empty>;
          const byId = new Map(d.parts.map((p) => [p.part_id, p]));
          const group = (ids: number[], title: string, color: string) => (
            <div className="flex flex-col gap-2.5">
              <span className="text-xs font-semibold text-muted-foreground">{title}</span>
              {ids.map((id) => {
                const p = byId.get(id);
                const weak = !!p && p.avg_mastery_pct < WEAK;
                return (
                  <div key={id} className="grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_3.25rem] items-center gap-3 text-sm">
                    <span className="flex min-w-0 flex-col leading-tight">
                      <b className="truncate">
                        Part {id} <span className="font-normal text-muted-foreground">· {PART_NAMES[id]}</span>
                      </b>
                      <span className="text-[11px] text-muted-foreground">{p ? `${p.learners} học viên` : "chưa có dữ liệu"}</span>
                    </span>
                    <Meter value={p?.avg_mastery_pct ?? 0} marker={WEAK} className={color} label={`Part ${id}: ${p ? Math.round(p.avg_mastery_pct) : 0}%`} />
                    <span className="flex items-center justify-end gap-1 font-semibold tabular-nums">
                      {weak && <TriangleAlert className="size-3.5 text-warning-foreground" aria-label="Yếu" />}
                      {p ? `${Math.round(p.avg_mastery_pct)}%` : "—"}
                    </span>
                  </div>
                );
              })}
            </div>
          );
          return (
            <>
              {group(LISTENING_PARTS, "Listening", "bg-viz-1")}
              {group([5, 6, 7], "Reading", "bg-viz-2")}
              <Legend
                items={[
                  { label: "Listening", className: "bg-viz-1" },
                  { label: "Reading", className: "bg-viz-2" },
                  { label: `Vạch: ngưỡng yếu ${WEAK}%`, className: "w-px h-3 bg-foreground/40 rounded-none" },
                ]}
              />
            </>
          );
        }}
      </Loaded>
    </Panel>
  );
}

// ---------- Chủ đề ngữ pháp yếu ----------

export function WeakTopicsPanel({ source }: { source: Source<LearnerOverview> }) {
  return (
    <Panel
      title="Chủ đề ngữ pháp yếu nhất"
      description="Nên bổ sung câu luyện ở đây"
      href="/dashboard/content/practice-pool"
      hrefLabel="Kho luyện tập"
    >
      <Loaded source={source} service="analytics-svc" skeleton="h-56">
        {(d) => {
          const weakParts = d.parts.filter((p) => p.avg_mastery_pct < WEAK);
          if (!d.grammar_topics.length && !weakParts.length)
            return <Empty>Chưa đủ câu trả lời để biết học viên yếu chủ đề nào (cần ≥ 20 câu mỗi chủ đề).</Empty>;
          return (
            <ul className="flex flex-col divide-y">
              {d.grammar_topics.map((t) => (
                <WeakRow
                  key={`g${t.topic_id}`}
                  name={t.name}
                  meta={`${t.learners} học viên · ${nf(t.n_answers)} câu trả lời`}
                  pct={t.avg_mastery_pct}
                  href="/dashboard/content/practice-pool"
                />
              ))}
              {weakParts.map((p) => (
                <WeakRow
                  key={`p${p.part_id}`}
                  name={`Part ${p.part_id} · ${PART_NAMES[p.part_id]}`}
                  meta={`Part yếu · ${p.learners} học viên`}
                  pct={p.avg_mastery_pct}
                  href={AI_PARTS.includes(p.part_id) ? "/dashboard/content/practice-pool" : `/dashboard/content/questions/new?part=P${p.part_id}`}
                />
              ))}
            </ul>
          );
        }}
      </Loaded>
    </Panel>
  );
}

function WeakRow({ name, meta, pct, href }: { name: string; meta: string; pct: number; href: string }) {
  const weak = pct < WEAK;
  return (
    <li className="flex items-center gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-baseline justify-between gap-2">
          <b className="truncate">{name}</b>
          <b className={cn("shrink-0 tabular-nums", weak && "flex items-center gap-1")}>
            {weak && <TriangleAlert className="size-3.5 text-warning-foreground" aria-label="Yếu" />}
            {Math.round(pct)}%
          </b>
        </span>
        <Meter value={pct} marker={WEAK} className={weak ? "bg-warning" : "bg-viz-1"} label={`${name}: ${Math.round(pct)}%`} />
        <span className="text-[11px] text-muted-foreground">{meta}</span>
      </span>
      <Button variant="outline" size="sm" render={<Link href={href} />} nativeButton={false}>
        Thêm câu
      </Button>
    </li>
  );
}
