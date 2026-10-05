"use client";

import { useState, type ComponentType, type ReactNode } from "react";
import {
  Bot,
  CircleCheck,
  CircleX,
  GraduationCap,
  Library,
  RefreshCw,
  Sparkles,
  Target,
  TriangleAlert,
  UserPlus,
  Users,
  MessageSquareText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { CoachPanel, JobsPanel, LabelPanel } from "./ai-panel";
import { Delta, Sparkline } from "./charts";
import { BankPanel, InventoryPanel, TodoPanel } from "./content-panel";
import { dayLabel, forbidden, nf, useOverview, type Overview, type Source } from "./data";
import { ActivityPanel, MasteryPanel, PredictionPanel, WeakTopicsPanel } from "./learning";
import { SectionLabel } from "./panel";

/**
 * Tổng quan admin: nhìn một lần biết hệ thống đang thế nào.
 * 1. Trạng thái các dịch vụ · 2. Chỉ số chính có so sánh kỳ trước · 3. Hoạt động + việc cần xử lý
 * · 4. Học viên (năng lực, điểm dự đoán, chủ đề yếu) · 5. Trợ lý AI · 6. Nội dung.
 * Chỉ số thật, không số mẫu. Nguồn và cách tính: components/admin/overview/data.ts.
 */

const RANGES = [7, 30, 90] as const;

export function AdminOverview() {
  const [days, setDays] = useState<number>(30);
  const { data, updatedAt, refreshing, refresh } = useOverview(days);
  const learners = data?.learners;
  const showLearners = !forbidden(learners);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="font-display text-[32px] leading-10 font-bold">Tổng quan</h1>
          <p className="text-sm text-muted-foreground">
            {updatedAt
              ? `Cập nhật lúc ${updatedAt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} · tự làm mới mỗi phút`
              : "Đang tải số liệu…"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div role="radiogroup" aria-label="Khoảng thời gian" className="flex rounded-lg bg-muted p-0.5">
            {RANGES.map((r) => (
              <button
                key={r}
                role="radio"
                aria-checked={days === r}
                onClick={() => setDays(r)}
                className={cn(
                  "cursor-pointer rounded-md px-3 py-1 text-sm font-semibold text-muted-foreground transition-colors",
                  days === r ? "bg-card text-foreground shadow-sm" : "hover:text-foreground",
                )}
              >
                {r} ngày
              </button>
            ))}
          </div>
          <Button variant="outline" size="icon" onClick={refresh} aria-label="Làm mới số liệu" disabled={refreshing}>
            <RefreshCw className={cn(refreshing && "animate-spin")} />
          </Button>
        </div>
      </header>

      <div className={cn("flex flex-col gap-6 transition-opacity", refreshing && "opacity-60")}>
        <SystemStatus data={data} />

        {showLearners && <Kpis data={data} days={days} />}

        <div className="grid items-stretch gap-6 xl:grid-cols-3">
          {showLearners ? (
            <ActivityPanel source={learners} days={days} className="xl:col-span-2" />
          ) : (
            <BankPanel all={data?.content} practice={data?.practicePool} className="xl:col-span-2" />
          )}
          <TodoPanel data={data} />
        </div>

        {showLearners && (
          <>
            <SectionLabel icon={GraduationCap}>Học viên</SectionLabel>
            <div className="grid items-start gap-6 lg:grid-cols-2 xl:grid-cols-3">
              <MasteryPanel source={learners} />
              <PredictionPanel source={learners} />
              <WeakTopicsPanel source={learners} />
            </div>
          </>
        )}

        <SectionLabel icon={Sparkles}>Trợ lý AI</SectionLabel>
        <div className="grid items-start gap-6 lg:grid-cols-2 xl:grid-cols-3">
          {!forbidden(data?.coach) && <CoachPanel source={data?.coach} />}
          <LabelPanel labels={data?.labels} content={data?.content} />
          <JobsPanel jobs={data?.jobs} status={data?.aiStatus} days={days} />
        </div>

        <SectionLabel icon={Library}>Nội dung</SectionLabel>
        <div className="grid items-start gap-6 xl:grid-cols-3">
          {showLearners && <BankPanel all={data?.content} practice={data?.practicePool} className="xl:col-span-2" />}
          <InventoryPanel data={data} />
        </div>
      </div>
    </div>
  );
}

// ---------- Trạng thái hệ thống ----------

type Health = "loading" | "ok" | "warn" | "down";

function health(s: Source<unknown>): Health {
  return s === undefined ? "loading" : s.error !== undefined ? "down" : "ok";
}

function SystemStatus({ data }: { data: Overview | undefined }) {
  const ai = data?.aiStatus;
  const jobs = data?.jobs?.data;
  const checks: { name: string; state: Health; detail: string }[] = [
    { name: "Nội dung", state: health(data?.content), detail: "content-svc" },
    ...(forbidden(data?.learners) ? [] : [{ name: "Phân tích", state: health(data?.learners), detail: "analytics-svc" }]),
    ...(forbidden(data?.users) ? [] : [{ name: "Tài khoản", state: health(data?.users), detail: "user-svc" }]),
    {
      name: "Dịch vụ AI",
      state: ai === undefined ? "loading" : ai.data?.api ? "ok" : "down",
      detail: "ai-svc",
    },
    {
      name: "Bộ xử lý AI",
      state: ai === undefined ? "loading" : !ai.data?.queue || !ai.data.worker ? "down" : ai.data.waiting ? "warn" : "ok",
      detail: !ai?.data
        ? "ai-consumer"
        : !ai.data.queue
          ? "không kết nối hàng đợi"
          : !ai.data.worker
            ? `dừng${ai.data.waiting ? ` · ${ai.data.waiting} việc chờ` : ""}`
            : `${ai.data.consumers} worker · ${ai.data.waiting ?? 0} việc chờ`,
    },
    {
      name: "Job AI",
      state: data?.jobs === undefined ? "loading" : !jobs ? "down" : jobs.failed_7d + jobs.stuck > 0 ? "warn" : "ok",
      detail: !jobs
        ? "ai-svc"
        : jobs.failed_7d + jobs.stuck > 0
          ? [jobs.failed_7d && `${jobs.failed_7d} lỗi 7 ngày`, jobs.stuck && `${jobs.stuck} treo`].filter(Boolean).join(" · ")
          : "0 lỗi / 7 ngày",
    },
  ];
  const down = checks.filter((c) => c.state === "down").length;
  const warn = checks.filter((c) => c.state === "warn").length;
  const loading = checks.some((c) => c.state === "loading");
  const overall: Health = loading ? "loading" : down ? "down" : warn ? "warn" : "ok";
  const headline = {
    loading: "Đang kiểm tra hệ thống…",
    ok: "Hệ thống hoạt động bình thường",
    warn: `${warn} mục cần chú ý`,
    down: `${down} thành phần đang lỗi`,
  }[overall];

  return (
    <section
      aria-label="Trạng thái hệ thống"
      className="flex flex-col gap-4 rounded-2xl bg-card p-4 ring-1 ring-foreground/8 shadow-card lg:flex-row lg:items-center"
    >
      <div className="flex shrink-0 items-center gap-3 lg:w-52">
        <StatusIcon state={overall} large />
        <div className="flex flex-col">
          <b className="text-sm">{headline}</b>
          <span className="text-xs text-muted-foreground">{checks.length} thành phần được theo dõi</span>
        </div>
      </div>
      <ul className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6 lg:border-l lg:pl-4">
        {checks.map((c) => (
          <li
            key={c.name}
            className={cn(
              "flex min-w-0 items-start gap-2 rounded-lg px-2.5 py-2",
              c.state === "down" && "bg-destructive/6",
              c.state === "warn" && "bg-warning/10",
            )}
          >
            <StatusIcon state={c.state} />
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-sm font-semibold">{c.name}</span>
              <span className="text-[11px] text-muted-foreground">
                {c.state === "down" && c.detail.endsWith("svc") ? `${c.detail} không phản hồi` : c.detail}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function StatusIcon({ state, large }: { state: Health; large?: boolean }) {
  const size = large ? "size-9 p-2" : "size-4 mt-0.5";
  if (state === "loading") return <Skeleton className={cn("shrink-0 rounded-full", large ? "size-9" : "size-4 mt-0.5")} />;
  const [Icon, cls, label] = {
    ok: [CircleCheck, "text-[oklch(0.5_0.13_155)] bg-success/12", "Bình thường"],
    warn: [TriangleAlert, "text-warning-foreground bg-warning/20", "Cần chú ý"],
    down: [CircleX, "text-destructive bg-destructive/10", "Lỗi"],
  }[state] as [ComponentType<{ className?: string; "aria-label"?: string }>, string, string];
  return <Icon className={cn("shrink-0 rounded-full", size, cls, !large && "bg-transparent")} aria-label={label} />;
}

// ---------- Chỉ số chính ----------

function Kpis({ data, days }: { data: Overview | undefined; days: number }) {
  const l = data?.learners?.data;
  const u = data?.users?.data;
  const c = data?.coach?.data;
  const prev = `${days} ngày trước`;
  // Nhãn ngày cho tooltip sparkline: ngày cuối là hôm nay (theo giờ VN, cùng cách chia ngày của API)
  const dayNames = (dates: string[]) => dates.map((d, i) => (i === dates.length - 1 ? `Hôm nay (${dayLabel(d)})` : dayLabel(d)));
  const lDays = l && dayNames(l.daily.map((d) => d.date));
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      <Kpi
        icon={Users}
        label="Học viên hoạt động"
        source={data?.learners}
        value={l && nf(l.period.active)}
        delta={l && <Delta current={l.period.active} previous={l.period.previous.active} period={prev} />}
        hint={l && `${nf(l.learners)} học viên từng làm bài`}
        trend={
          l && (
            <Sparkline
              values={l.daily.map((d) => d.learners)}
              labels={lDays}
              describe={(i) => `${nf(l.daily[i].learners)} học viên · ${nf(l.daily[i].attempts)} bài`}
              label="Học viên hoạt động mỗi ngày"
            />
          )
        }
      />
      <Kpi
        icon={MessageSquareText}
        label="Câu trả lời"
        source={data?.learners}
        value={l && nf(l.period.answers)}
        delta={l && <Delta current={l.period.answers} previous={l.period.previous.answers} period={prev} />}
        hint={l && `${nf(l.answers_total)} câu từ trước tới nay`}
        trend={
          l && (
            <Sparkline
              values={l.daily.map((d) => d.answers)}
              labels={lDays}
              describe={(i) => `${nf(l.daily[i].answers)} câu`}
              label="Câu trả lời mỗi ngày"
            />
          )
        }
      />
      <Kpi
        icon={Target}
        label="Tỉ lệ trả lời đúng"
        source={data?.learners}
        value={l && (l.period.accuracy_pct == null ? "—" : `${nf(l.period.accuracy_pct, 1)}%`)}
        delta={l && <Delta current={l.period.accuracy_pct} previous={l.period.previous.accuracy_pct} unit="pp" period={prev} />}
        hint={l && `trên ${nf(l.period.answers)} câu trong ${days} ngày`}
        trend={
          l && (
            <Sparkline
              values={l.daily.map((d) => d.accuracy_pct)}
              labels={lDays}
              describe={(i) => {
                const d = l.daily[i];
                return d.accuracy_pct == null ? "không có câu trả lời" : `${nf(d.accuracy_pct, 1)}% đúng · ${nf(d.answers)} câu`;
              }}
              label="Tỉ lệ đúng mỗi ngày"
            />
          )
        }
      />
      {!forbidden(data?.users) && (
        <Kpi
          icon={UserPlus}
          label="Tài khoản mới"
          source={data?.users}
          value={u && nf(u.newUsers)}
          delta={u && <Delta current={u.newUsers} previous={u.newUsersPrev} period={prev} />}
          hint={u && `tổng ${nf(u.total)} tài khoản${u.locked ? ` · ${u.locked} bị khóa` : ""}`}
          trend={
            u && (
              <Sparkline
                values={u.daily.map((d) => d.users)}
                labels={dayNames(u.daily.map((d) => d.date))}
                describe={(i) => `${nf(u.daily[i].users)} tài khoản mới`}
                label="Tài khoản đăng ký mỗi ngày"
              />
            )
          }
        />
      )}
      {!forbidden(data?.coach) && (
        <Kpi
          icon={Bot}
          label="Làm theo gợi ý AI"
          source={data?.coach}
          value={
            c &&
            (c.total ? (
              <span className="flex items-baseline gap-3">
                <span>
                  {nf(c.accept_rate, 1)}% <span className="text-xs font-medium text-muted-foreground">bấm theo</span>
                </span>
                <span>
                  {nf(c.complete_rate, 1)}% <span className="text-xs font-medium text-muted-foreground">làm xong</span>
                </span>
              </span>
            ) : (
              "—"
            ))
          }
          hint={
            c &&
            (c.total
              ? `${nf(c.total)} gợi ý của AI Coach · ${nf(c.completed)} bài đã nộp`
              : "chưa có gợi ý nào được ghi nhận")
          }
        />
      )}
    </div>
  );
}

function Kpi({
  icon: Icon,
  label,
  source,
  value,
  delta,
  hint,
  trend,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  source: Source<unknown>;
  value?: ReactNode;
  delta?: ReactNode;
  hint?: string | false;
  trend?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-2xl bg-card p-4 ring-1 ring-foreground/8 shadow-card">
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="grid size-7 place-items-center rounded-lg bg-primary/6 text-primary">
          <Icon className="size-4" />
        </span>
        {label}
      </span>
      {source === undefined ? (
        <Skeleton className="h-16 w-full" />
      ) : source.error !== undefined ? (
        <span className="text-sm text-destructive">Không tải được</span>
      ) : (
        <>
          <b className="text-[28px] leading-8 font-bold">{value}</b>
          <div className="min-h-5">{delta}</div>
          {trend}
          {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
        </>
      )}
    </div>
  );
}
