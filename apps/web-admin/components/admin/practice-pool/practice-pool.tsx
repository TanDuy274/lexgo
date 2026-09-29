"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Check, Loader2, RefreshCw, TriangleAlert, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmModal } from "@/components/admin/content/shared/confirm-modal";
import { PageHeader } from "@/components/lexgo/page-header";
import { ApiError, fetchApi } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * Kho luyện tập: câu `pool = practice` dùng cho đề luyện và bài luyện điểm yếu (học viên không gặp các câu
 * này trong đề thi thử). Admin xem độ phủ theo chủ đề ngữ pháp / Part so với chỉ tiêu, bấm "Sinh bù" để AI
 * sinh đúng số câu còn thiếu (ai-svc /generate/question → câu chờ duyệt, mặc định vào kho luyện), rồi duyệt ở
 * Ngân hàng câu hỏi. Độ phủ: content-svc GET /tests/practice-coverage; mức thành thạo học viên: analytics C10.
 */

type Diff = "easy" | "medium" | "hard";
type Counts = Partial<Record<string, { approved: number; pending: number }>>;
type Coverage = {
  topics: { id: number; code: string; name: string; byDifficulty: Counts }[];
  parts: {
    id: number;
    code: string;
    name: string;
    skill: string;
    byDifficulty: Counts;
    groups: { approved: number; pending: number };
  }[];
};
type Mastery = { avg_mastery_pct: number; learners: number; n_answers: number };
type LearnerOverview = {
  parts: (Mastery & { part_id: number })[];
  grammar_topics: (Mastery & { topic_id: number })[];
};

type JobStatus = "queued" | "processing" | "done" | "failed" | "cancelled";
type Job = {
  id: string;
  label: string;
  questions: number;
  status: JobStatus;
  error?: string | null;
  createdAt: number;
};
/** Một lần gọi /generate/question (tối đa 20 câu hoặc 20 đoạn) */
type PlanItem = { label: string; questions: number; body: Record<string, unknown> };

const DIFFS: Diff[] = ["easy", "medium", "hard"];
const DIFF_LABEL: Record<Diff, string> = { easy: "Dễ", medium: "Trung bình", hard: "Khó" };
/** Chỉ tiêu mỗi mục chia theo độ khó */
const DIFF_SHARE: Record<Diff, number> = { easy: 0.3, medium: 0.4, hard: 0.3 };
/** 30 câu ≈ một chặng 3 task × 10 câu mà người học không gặp lại câu cũ */
const DEFAULT_TARGET = 30;
const MAX_PER_JOB = 20;
const WEAK = 50;
/** Dưới số câu trả lời này thì % trung bình chưa đáng tin (cùng ngưỡng với Tổng quan) */
const MIN_ANSWERS = 20;
const JOBS_KEY = "lexgo.practice-pool.jobs";
const ONE_ANSWER =
  "Chỉ đúng MỘT đáp án đúng; các đáp án nhiễu phải sai rõ ràng về ngữ pháp hoặc nghĩa.";

/** Cách sinh theo Part. P1 cần ảnh (trang Sinh bằng AI); P5 sinh theo chủ đề ngữ pháp. */
const PART_GEN: Record<string, { perGroup: number; audio: boolean; extra?: Record<string, unknown>; note?: string }> = {
  P2: { perGroup: 1, audio: true },
  P3: { perGroup: 3, audio: true },
  P4: { perGroup: 3, audio: true },
  P6: {
    perGroup: 4,
    audio: false,
    extra: { questions_per_passage: 4 },
    note: "Mỗi đoạn có đúng 1 câu chèn câu: 4 lựa chọn là 4 câu hoàn chỉnh, gắn dạng sentence-insertion.",
  },
  P7: { perGroup: 3, audio: false, extra: { questions_per_passage: 3, passage_format: "single" } },
};

const have = (c: Counts, d: string) => (c[d]?.approved ?? 0) + (c[d]?.pending ?? 0);
const goalFor = (target: number, d: Diff) => Math.round(target * DIFF_SHARE[d]);
const needFor = (c: Counts, target: number, d: Diff) => Math.max(0, goalFor(target, d) - have(c, d));

/** Chia `units` (câu hoặc đoạn) thành các job ≤ MAX_PER_JOB */
function chunks(units: number): number[] {
  const out: number[] = [];
  for (let left = units; left > 0; left -= MAX_PER_JOB) out.push(Math.min(MAX_PER_JOB, left));
  return out;
}

function planTopic(t: Coverage["topics"][number], p5Id: number, target: number): PlanItem[] {
  return DIFFS.flatMap((d) =>
    chunks(needFor(t.byDifficulty, target, d)).map((n) => ({
      label: `${t.name} · ${DIFF_LABEL[d]}`,
      questions: n,
      body: {
        exam_id: 1,
        part_id: p5Id,
        part_code: "P5",
        count: n,
        difficulty: d,
        grammar_topic_ids: [t.id],
        // Prompt chỉ nhận id chủ đề, nên ghi rõ tên để LLM biết cần kiểm tra chủ điểm nào
        style_notes: `Mỗi câu PHẢI kiểm tra chủ điểm ${t.name} (${t.code}). ${ONE_ANSWER}`,
      },
    })),
  );
}

function planPart(p: Coverage["parts"][number], target: number): PlanItem[] {
  const cfg = PART_GEN[p.code];
  if (!cfg) return [];
  return DIFFS.flatMap((d) => {
    const units = Math.ceil(needFor(p.byDifficulty, target, d) / cfg.perGroup);
    return chunks(units).map((n) => ({
      label: `${p.code} · ${DIFF_LABEL[d]}`,
      questions: n * cfg.perGroup,
      body: {
        exam_id: 1,
        part_id: p.id,
        part_code: p.code,
        count: n,
        difficulty: d,
        ...cfg.extra,
        audio_config: { enabled: cfg.audio },
        style_notes: [cfg.note, ONE_ANSWER].filter(Boolean).join(" "),
      },
    }));
  });
}

// Danh sách lượt sinh lưu ở localStorage (tiện cho người đang xem, tải lại trang vẫn theo dõi tiếp);
// trình duyệt chặn storage thì giữ trong bộ nhớ.
let memoryJobs = "[]";
const jobListeners = new Set<() => void>();
function readJobsRaw(): string {
  try {
    return localStorage.getItem(JOBS_KEY) ?? memoryJobs;
  } catch {
    return memoryJobs;
  }
}
function parseJobs(raw: string): Job[] {
  try {
    return JSON.parse(raw) as Job[];
  } catch {
    return [];
  }
}
function writeJobs(jobs: Job[]) {
  memoryJobs = JSON.stringify(jobs.slice(0, 40));
  try {
    localStorage.setItem(JOBS_KEY, memoryJobs);
  } catch {
    // giữ trong bộ nhớ
  }
  jobListeners.forEach((l) => l());
}
function subscribeJobs(cb: () => void) {
  jobListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    jobListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function PracticePool() {
  const [coverage, setCoverage] = useState<Coverage | null | undefined>(undefined);
  const [learners, setLearners] = useState<LearnerOverview | null>(null);
  const [target, setTarget] = useState(DEFAULT_TARGET);
  const jobsRaw = useSyncExternalStore(subscribeJobs, readJobsRaw, () => "[]");
  const jobs = useMemo(() => parseJobs(jobsRaw), [jobsRaw]);
  const [confirm, setConfirm] = useState<{ title: string; plan: PlanItem[] } | null>(null);
  const [sending, setSending] = useState(false);

  const loadCoverage = useCallback(() => {
    fetchApi("/content-svc/tests/practice-coverage", { silent: true })
      .then(setCoverage)
      .catch(() => setCoverage(null));
  }, []);

  useEffect(() => {
    loadCoverage();
    // topics=all: đủ mọi chủ đề đã có câu trả lời (mặc định C10 chỉ trả 5 chủ đề yếu nhất)
    fetchApi("/analytics-svc/admin/overview?topics=all", { silent: true })
      .then(setLearners)
      .catch(() => setLearners(null));
  }, [loadCoverage]);

  const updateJobs = useCallback((fn: (jobs: Job[]) => Job[]) => writeJobs(fn(parseJobs(readJobsRaw()))), []);

  // Theo dõi job đang chạy; job xong thì tải lại độ phủ
  const activeIds = jobs.filter((j) => j.status === "queued" || j.status === "processing").map((j) => j.id);
  const activeKey = activeIds.join(",");
  useEffect(() => {
    if (!activeKey) return;
    const ids = activeKey.split(",");
    const t = setInterval(async () => {
      const results = await Promise.all(
        ids.map((id) =>
          fetchApi(`/ai-svc/generate/job/${id}`, { silent: true }).catch(() => null) as Promise<{
            status: JobStatus;
            error_message?: string | null;
          } | null>,
        ),
      );
      let finished = false;
      updateJobs((prev) =>
        prev.map((j) => {
          const r = results[ids.indexOf(j.id)];
          if (!r || r.status === j.status) return j;
          if (r.status === "done" || r.status === "failed") finished = true;
          return { ...j, status: r.status, error: r.error_message };
        }),
      );
      if (finished) loadCoverage();
    }, 5000);
    return () => clearInterval(t);
  }, [activeKey, updateJobs, loadCoverage]);

  const p5Id = coverage?.parts.find((p) => p.code === "P5")?.id;
  const topicMastery = useMemo(
    () => new Map((learners?.grammar_topics ?? []).map((t) => [t.topic_id, t])),
    [learners],
  );
  const partMastery = useMemo(() => new Map((learners?.parts ?? []).map((p) => [p.part_id, p])), [learners]);

  const topicRows = useMemo(() => {
    if (!coverage || !p5Id) return [];
    return coverage.topics
      .map((t) => ({ t, plan: planTopic(t, p5Id, target), mastery: topicMastery.get(t.id) }))
      .sort(
        (a, b) =>
          (a.mastery?.avg_mastery_pct ?? 101) - (b.mastery?.avg_mastery_pct ?? 101) ||
          sum(b.plan) - sum(a.plan),
      );
  }, [coverage, p5Id, target, topicMastery]);
  const partRows = useMemo(
    () =>
      (coverage?.parts ?? []).map((p) => ({ p, plan: planPart(p, target), mastery: partMastery.get(p.id) })),
    [coverage, target, partMastery],
  );
  const allPlan = [...topicRows, ...partRows].flatMap((r) => r.plan);
  const pending = coverage
    ? coverage.parts.reduce((s, p) => s + DIFFS.reduce((x, d) => x + (p.byDifficulty[d]?.pending ?? 0), 0), 0)
    : 0;

  const send = async (plan: PlanItem[]) => {
    setSending(true);
    const created: Job[] = [];
    let failed = 0;
    // Gửi lần lượt: ai-consumer xử lý từng job một (prefetch 1), đóng trang thì job đã gửi vẫn chạy
    for (const item of plan) {
      try {
        const res: { job_id: string } = await fetchApi("/ai-svc/generate/question", {
          method: "POST",
          body: JSON.stringify(item.body),
          silent: true,
        });
        created.push({
          id: res.job_id,
          label: item.label,
          questions: item.questions,
          status: "queued",
          createdAt: Date.now(),
        });
      } catch (e) {
        failed++;
        if (failed === 1) toast.error("Không gửi được yêu cầu sinh câu", { description: (e as ApiError).message });
      }
    }
    updateJobs((prev) => [...created, ...prev]);
    setSending(false);
    if (created.length)
      toast.success(`Đã xếp hàng ${created.length} lượt sinh (~${sum(plan)} câu)`, {
        description: "AI sinh lần lượt từng lượt; câu mới ở trạng thái chờ duyệt.",
      });
  };

  const ask = (title: string, plan: PlanItem[]) => setConfirm({ title, plan });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <PageHeader
        title="Kho luyện tập"
        breadcrumb={[{ label: "AI" }, { label: "Kho luyện tập" }]}
        description="Câu dùng cho đề luyện và bài luyện điểm yếu. Học viên không gặp các câu này trong đề thi thử."
        action={
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/dashboard/content/questions?pool=practice&status=pending&part=P5" />}
            nativeButton={false}
          >
            Duyệt câu chờ{pending ? ` (${pending})` : ""}
          </Button>
        }
      />

      <Card>
        <CardContent className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <span className="font-semibold">Chỉ tiêu mỗi mục</span>
            <Input
              type="number"
              min={10}
              max={100}
              step={5}
              value={target}
              onChange={(e) => setTarget(Math.min(100, Math.max(10, Number(e.target.value) || DEFAULT_TARGET)))}
              className="w-20"
            />
            <span className="text-muted-foreground">
              câu (Dễ {goalFor(target, "easy")} · TB {goalFor(target, "medium")} · Khó {goalFor(target, "hard")})
            </span>
          </label>
          <p className="text-xs text-muted-foreground">
            {DEFAULT_TARGET} câu ≈ đủ một chặng lộ trình (3 lượt × 10 câu) mà không gặp lại câu cũ.
          </p>
          <Button
            className="ml-auto"
            size="sm"
            disabled={!allPlan.length || sending}
            onClick={() => ask("Sinh bù toàn bộ kho luyện", allPlan)}
          >
            {sending && <Loader2 className="animate-spin" />}
            Sinh bù tất cả{allPlan.length ? ` (~${sum(allPlan)} câu)` : ""}
          </Button>
        </CardContent>
      </Card>

      {jobs.length > 0 && <JobsPanel jobs={jobs} onClear={() => updateJobs((prev) => prev.filter((j) => j.status === "queued" || j.status === "processing"))} />}

      {coverage === undefined ? (
        <Skeleton className="h-96 w-full" />
      ) : coverage === null ? (
        <Card>
          <CardContent className="flex items-center gap-2 text-sm text-destructive">
            <TriangleAlert className="size-4" /> Không tải được độ phủ kho luyện (content-svc /tests/practice-coverage).
            <Button variant="ghost" size="sm" onClick={loadCoverage}>
              <RefreshCw /> Thử lại
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <Section
            title="Chủ đề ngữ pháp · Part 5"
            hint="Bài luyện theo chủ đề lấy câu lẻ Part 5. Xếp theo thành thạo TB của học viên, yếu nhất lên đầu (cam: dưới 50%)."
          >
            {topicRows.map(({ t, plan, mastery }) => (
              <CoverageRow
                key={t.id}
                name={t.name}
                counts={t.byDifficulty}
                target={target}
                mastery={mastery}
                plan={plan}
                disabled={sending}
                onGenerate={() => ask(`Sinh bù chủ đề ${t.name}`, plan)}
              />
            ))}
          </Section>

          <Section title="Theo Part" hint="Part nhóm câu (3, 4, 6, 7) sinh theo đoạn; Part nghe có audio TTS.">
            {partRows.map(({ p, plan, mastery }) => (
              <CoverageRow
                key={p.id}
                name={`${p.code} · ${p.name}`}
                sub={
                  p.groups.approved + p.groups.pending > 0
                    ? `${p.groups.approved} nhóm đã duyệt${p.groups.pending ? ` · ${p.groups.pending} chờ` : ""}`
                    : undefined
                }
                counts={p.byDifficulty}
                target={target}
                mastery={mastery}
                plan={plan}
                disabled={sending}
                onGenerate={() => ask(`Sinh bù ${p.code}`, plan)}
                note={
                  p.code === "P1"
                    ? { text: "Cần ảnh", href: "/dashboard/content/questions/generate-ai?part=1" }
                    : p.code === "P5"
                      ? { text: "Sinh theo chủ đề ở bảng trên" }
                      : undefined
                }
              />
            ))}
          </Section>
        </>
      )}

      <ConfirmModal
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.title ?? ""}
        description={
          confirm
            ? `AI sẽ sinh khoảng ${sum(confirm.plan)} câu qua ${confirm.plan.length} lượt: ${confirm.plan
                .map((p) => `${p.label} (${p.questions})`)
                .join(", ")}. Câu mới ở trạng thái chờ duyệt, thuộc kho luyện tập.`
            : undefined
        }
        confirmText="Sinh câu"
        variant="default"
        onConfirm={async () => {
          const plan = confirm?.plan ?? [];
          setConfirm(null);
          await send(plan);
        }}
      />
    </div>
  );
}

function sum(plan: PlanItem[]) {
  return plan.reduce((s, p) => s + p.questions, 0);
}

function Section({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-xl font-bold">{title}</h2>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Card className="py-0">
        <CardContent className="px-0">
          <div className="hidden grid-cols-[minmax(0,14rem)_6rem_repeat(3,minmax(0,1fr))_4rem_7rem] gap-3 border-b px-4 py-2 text-xs font-semibold text-muted-foreground md:grid">
            <span>Mục</span>
            <span title="Mức thành thạo trung bình của học viên ở mục này (analytics C10)">Thành thạo TB</span>
            {DIFFS.map((d) => (
              <span key={d}>{DIFF_LABEL[d]}</span>
            ))}
            <span className="text-right">Thiếu</span>
            <span />
          </div>
          <ul>{children}</ul>
        </CardContent>
      </Card>
    </section>
  );
}

function CoverageRow({
  name,
  sub,
  counts,
  target,
  mastery,
  plan,
  disabled,
  onGenerate,
  note,
}: {
  name: string;
  sub?: string;
  counts: Counts;
  target: number;
  mastery?: Mastery;
  plan: PlanItem[];
  disabled: boolean;
  onGenerate: () => void;
  note?: { text: string; href?: string };
}) {
  const missing = DIFFS.reduce((s, d) => s + needFor(counts, target, d), 0);
  return (
    <li className="grid grid-cols-2 items-center gap-3 border-b px-4 py-3 text-sm last:border-b-0 md:grid-cols-[minmax(0,14rem)_6rem_repeat(3,minmax(0,1fr))_4rem_7rem]">
      <span className="col-span-2 flex min-w-0 flex-col md:col-span-1">
        <b className="truncate">{name}</b>
        {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
      </span>
      <span className="flex flex-col text-xs">
        <span className="md:hidden text-muted-foreground">Thành thạo TB</span>
        {mastery ? (
          <>
            <span
              className={cn(
                "font-semibold",
                mastery.n_answers < MIN_ANSWERS
                  ? "text-muted-foreground"
                  : mastery.avg_mastery_pct < WEAK
                    ? "text-warning"
                    : "text-foreground",
              )}
              title={
                mastery.n_answers < MIN_ANSWERS
                  ? `Mới có ${mastery.n_answers} câu trả lời, số liệu chưa đáng tin`
                  : `Trung bình của ${mastery.learners} học viên, ${mastery.n_answers} câu trả lời`
              }
            >
              {Math.round(mastery.avg_mastery_pct)}%
            </span>
            <span className="text-muted-foreground">
              {mastery.learners} HV{mastery.n_answers < MIN_ANSWERS ? " · ít dữ liệu" : ""}
            </span>
          </>
        ) : (
          <span className="text-muted-foreground" title="Chưa học viên nào làm câu thuộc mục này">
            Chưa có
          </span>
        )}
      </span>
      {DIFFS.map((d) => {
        const goal = goalFor(target, d);
        const approved = counts[d]?.approved ?? 0;
        const waiting = counts[d]?.pending ?? 0;
        const ok = approved + waiting >= goal;
        return (
          <span key={d} className="flex flex-col gap-1 text-xs">
            <span className="md:hidden text-muted-foreground">{DIFF_LABEL[d]}</span>
            <span className="tabular-nums">
              <b className={ok ? "text-foreground" : "text-warning"}>{approved}</b>
              <span className="text-muted-foreground">/{goal}</span>
              {waiting > 0 && <span className="text-muted-foreground"> · +{waiting} chờ</span>}
            </span>
            <span className="h-1.5 overflow-hidden rounded-full bg-muted">
              <span
                className={cn("block h-full rounded-full", ok ? "bg-primary" : "bg-warning")}
                style={{ width: `${Math.min(100, ((approved + waiting) / Math.max(1, goal)) * 100)}%` }}
              />
            </span>
          </span>
        );
      })}
      <span className="text-right tabular-nums">
        {missing > 0 ? <b className="text-warning">{missing}</b> : <Check className="ml-auto size-4 text-primary" />}
      </span>
      <span className="text-right">
        {note ? (
          note.href ? (
            <Button variant="ghost" size="sm" render={<Link href={note.href} />} nativeButton={false}>
              {note.text}
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">{note.text}</span>
          )
        ) : (
          <Button variant="outline" size="sm" disabled={disabled || plan.length === 0} onClick={onGenerate}>
            Sinh bù
          </Button>
        )}
      </span>
    </li>
  );
}

const STATUS: Record<JobStatus, { label: string; variant: "neutral" | "warning" | "success" | "danger" }> = {
  queued: { label: "Chờ", variant: "neutral" },
  processing: { label: "Đang sinh", variant: "warning" },
  done: { label: "Xong", variant: "success" },
  failed: { label: "Lỗi", variant: "danger" },
  cancelled: { label: "Đã hủy", variant: "neutral" },
};

function JobsPanel({ jobs, onClear }: { jobs: Job[]; onClear: () => void }) {
  const running = jobs.filter((j) => j.status === "queued" || j.status === "processing").length;
  const done = jobs.filter((j) => j.status === "done").reduce((s, j) => s + j.questions, 0);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">Lượt sinh gần đây</h2>
          <p className="text-xs text-muted-foreground">
            {running ? `${running} lượt đang chờ / đang sinh (AI sinh lần lượt). ` : ""}
            {done ? `Đã sinh ~${done} câu, cần duyệt trước khi học viên dùng được.` : ""}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClear} disabled={jobs.length === running}>
          <X /> Xóa lượt đã xong
        </Button>
      </div>
      <Card className="py-0">
        <CardContent className="px-0">
          <ul className="max-h-72 overflow-y-auto">
            {jobs.map((j) => (
              <li key={j.id} className="flex items-center gap-3 border-b px-4 py-2 text-sm last:border-b-0">
                <Badge variant={STATUS[j.status].variant}>
                  {(j.status === "queued" || j.status === "processing") && <Loader2 className="animate-spin" />}
                  {STATUS[j.status].label}
                </Badge>
                <span className="min-w-0 flex-1 truncate">{j.label}</span>
                <span className="text-xs text-muted-foreground tabular-nums">~{j.questions} câu</span>
                {j.error && (
                  <span className="max-w-64 truncate text-xs text-destructive" title={j.error}>
                    {j.error}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </section>
  );
}
