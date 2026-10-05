"use client";

import { CircleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Legend, Meter } from "./charts";
import { nf, type AiStatus, type CoachStats, type ContentStats, type JobsSummary, type LabelStats, type Source } from "./data";
import { Empty, Loaded, Panel } from "./panel";

const SOURCE_LABEL: Record<string, string> = {
  coach_created: "Bài luyện Coach tạo",
  path_task: "Nhiệm vụ lộ trình",
  next_action: "Việc nên làm tiếp",
  attempt_weak: "Chủ đề yếu của bài vừa làm",
  unknown: "Khác",
};

const JOB_LABEL: Record<string, string> = {
  generate_question: "Sinh câu hỏi",
  generate_test_audio: "Audio đề thi",
  generate_vocabulary: "Sinh từ vựng",
  generate_vocabulary_audio: "Audio từ vựng",
};

// ---------- FR-20: học viên có làm theo gợi ý của AI Coach không ----------

export function CoachPanel({ source }: { source: Source<CoachStats> }) {
  return (
    <Panel title="Gợi ý của AI Coach" description="Học viên bấm theo và làm xong gợi ý đến đâu (đánh giá hiệu quả AI Agent)">
      <Loaded source={source} service="ai-svc" skeleton="h-40">
        {(c) =>
          !c.total ? (
            <Empty>Chưa có gợi ý nào được ghi nhận. Tỉ lệ làm theo sẽ hiện khi học viên dùng AI Coach và lộ trình.</Empty>
          ) : (
            <>
              <dl className="grid grid-cols-3 gap-3">
                <Stage label="Gợi ý" value={nf(c.total)} />
                <Stage label="Bấm theo" value={`${nf(c.accept_rate, 1)}%`} hint={`${nf(c.accepted)} gợi ý`} />
                <Stage label="Làm xong" value={`${nf(c.complete_rate, 1)}%`} hint={`${nf(c.completed)} bài đã nộp`} />
              </dl>
              <ul className="flex flex-col gap-3 border-t pt-3">
                {c.by_source.map((s) => {
                  const name = SOURCE_LABEL[s.source] ?? s.source;
                  return (
                    <li key={s.source} className="flex flex-col gap-1 text-sm">
                      <span className="flex justify-between gap-2">
                        <span>
                          {name} <span className="text-muted-foreground">· {nf(s.total)}</span>
                        </span>
                        <span className="text-muted-foreground tabular-nums">
                          bấm <b className="text-foreground">{nf(s.accept_rate, 1)}%</b> · xong{" "}
                          <b className="text-foreground">{nf(s.complete_rate, 1)}%</b>
                        </span>
                      </span>
                      <span
                        className="relative block h-2 w-full rounded-full bg-muted"
                        role="img"
                        aria-label={`${name}: bấm theo ${s.accept_rate}%, làm xong ${s.complete_rate}%`}
                      >
                        <span className="absolute inset-y-0 left-0 rounded-full bg-viz-1/35" style={{ width: `${s.accept_rate}%` }} />
                        <span className="absolute inset-y-0 left-0 rounded-full bg-viz-1" style={{ width: `${s.complete_rate}%` }} />
                      </span>
                    </li>
                  );
                })}
              </ul>
              <Legend
                items={[
                  { label: "Bấm theo", className: "bg-viz-1/35" },
                  { label: "Làm xong (nộp bài mở từ gợi ý)", className: "bg-viz-1" },
                ]}
              />
            </>
          )
        }
      </Loaded>
    </Panel>
  );
}

function Stage({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-2xl leading-8 font-bold">{value}</dd>
      {hint && <dd className="text-[11px] text-muted-foreground">{hint}</dd>}
    </div>
  );
}

// ---------- AI hỗ trợ soạn: câu do AI sinh, nhãn AI được giữ nguyên ----------

export function LabelPanel({ labels, content }: { labels: Source<LabelStats>; content: Source<ContentStats> }) {
  return (
    <Panel
      title="AI hỗ trợ soạn nội dung"
      description="Phần ngân hàng do AI sinh và độ tin cậy của nhãn AI gợi ý"
      href="/dashboard/content/questions"
      hrefLabel="Ngân hàng"
    >
      <Loaded source={content} service="content-svc" skeleton="h-12">
        {(c) => {
          const pct = c.total ? (c.aiGenerated / c.total) * 100 : 0;
          return (
            <div className="flex flex-col gap-1.5 text-sm">
              <span className="flex justify-between gap-2">
                <span>Câu do AI sinh</span>
                <span className="tabular-nums">
                  <b>{nf(pct, 1)}%</b>
                  <span className="text-muted-foreground">
                    {" "}
                    · {nf(c.aiGenerated)}/{nf(c.total)}
                  </span>
                </span>
              </span>
              <Meter value={pct} label={`Câu do AI sinh: ${nf(pct, 1)}%`} />
            </div>
          );
        }}
      </Loaded>
      <div className="flex flex-col gap-3 border-t pt-4">
        <span className="text-xs font-semibold text-muted-foreground">Người duyệt giữ nguyên nhãn AI</span>
        <Loaded source={labels} service="ai-svc" skeleton="h-24">
          {(l) =>
            !l.total ? (
              <Empty>Chưa có câu nào được lưu với nhãn AI gợi ý.</Empty>
            ) : (
              <>
                {(
                  [
                    ["Độ khó", l.keptDifficulty],
                    ["Chủ đề", l.keptTopics],
                    ["Dạng câu", l.keptFormats],
                  ] as const
                ).map(([name, v]) => (
                  <div key={name} className="grid grid-cols-[5rem_minmax(0,1fr)_3.5rem] items-center gap-3 text-sm">
                    <span>{name}</span>
                    <Meter value={v ?? 0} label={`${name}: ${v ?? 0}%`} />
                    <b className="text-right tabular-nums">{nf(v ?? 0, 1)}%</b>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">Trên {nf(l.total)} câu đã duyệt có nhãn AI.</p>
              </>
            )
          }
        </Loaded>
      </div>
    </Panel>
  );
}

// ---------- Job sinh nội dung (ai-consumer) ----------

const SEGMENTS = [
  { key: "done", label: "Hoàn tất", className: "bg-success" },
  { key: "failed", label: "Lỗi", className: "bg-destructive" },
  { key: "running", label: "Đang chạy / chờ", className: "bg-warning" },
  { key: "cancelled", label: "Đã hủy", className: "bg-muted-foreground/40" },
] as const;

export function JobsPanel({ jobs, status, days }: { jobs: Source<JobsSummary>; status: Source<AiStatus>; days: number }) {
  return (
    <Panel
      title="Sinh nội dung bằng AI"
      description={`Lô sinh câu, từ vựng, audio trong ${days} ngày`}
      href="/dashboard/content/exam-pool?lots=all"
      hrefLabel="Các lô"
    >
      <Loaded source={jobs} service="ai-svc" skeleton="h-40">
        {(j) => {
          const p = j.period;
          const worker = status?.data;
          return (
            <>
              <div className="flex items-baseline gap-2">
                <b className="text-3xl leading-9 font-bold">{nf(p?.total ?? 0)}</b>
                <span className="text-sm text-muted-foreground">job</span>
                {worker && (
                  <span className="ml-auto text-xs text-muted-foreground">
                    {worker.worker ? `${worker.consumers} bộ xử lý` : "Không có bộ xử lý"}
                    {worker.waiting ? ` · ${worker.waiting} việc chờ` : ""}
                  </span>
                )}
              </div>
              {!p?.total ? (
                <Empty>Chưa có job AI nào trong {days} ngày qua.</Empty>
              ) : (
                <>
                  <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full" role="img" aria-label={SEGMENTS.map((s) => `${s.label} ${p[s.key]}`).join(", ")}>
                    {SEGMENTS.filter((s) => p[s.key] > 0).map((s) => (
                      <span key={s.key} className={cn("h-full first:rounded-l-full last:rounded-r-full", s.className)} style={{ flexGrow: p[s.key] }} />
                    ))}
                  </div>
                  <Legend
                    items={SEGMENTS.filter((s) => p[s.key] > 0).map((s) => ({
                      label: (
                        <>
                          {s.label} <b className="text-foreground">{nf(p[s.key])}</b>
                        </>
                      ),
                      className: s.className,
                    }))}
                  />
                  <ul className="flex flex-col gap-1.5 border-t pt-3 text-sm">
                    {p.by_type.map((t) => (
                      <li key={t.job_type} className="flex justify-between gap-2">
                        <span>{JOB_LABEL[t.job_type] ?? t.job_type}</span>
                        <span className="tabular-nums">
                          <b>{nf(t.total)}</b>
                          {t.failed > 0 && <span className="text-destructive"> · {t.failed} lỗi</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {j.last_error && (
                <p className="flex items-start gap-2 rounded-lg bg-destructive/6 px-3 py-2 text-xs text-destructive">
                  <CircleAlert className="mt-px size-3.5 shrink-0" />
                  <span className="line-clamp-2">Lỗi gần nhất: {j.last_error}</span>
                </p>
              )}
            </>
          );
        }}
      </Loaded>
    </Panel>
  );
}
