"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, Loader2, RefreshCw, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmModal } from "@/components/admin/content/shared/confirm-modal";
import { PageHeader } from "@/components/lexgo/page-header";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { GenerateForm } from "@/components/admin/generate/generate-form";
import { LotsPanel } from "@/components/admin/generate/lots-panel";
import { estimateCalls } from "@/lib/generate";
import { PART_NAMES, type PartCode } from "@/lib/content";
import { ApiError, fetchApi } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * Kho luyện tập: câu `pool = practice` dùng cho đề luyện và bài luyện điểm yếu (học viên không gặp các câu
 * này trong đề thi thử). Admin xem độ phủ theo chủ đề ngữ pháp / Part so với chỉ tiêu, bấm "Sinh bù" để AI
 * sinh đúng số câu còn thiếu (ai-svc /generate/question, kho practice → câu chờ duyệt), rồi duyệt theo lô ở
 * Ngân hàng câu hỏi. Lô sinh và form Part 1 dùng chung với Kho đề thi (components/admin/generate).
 * Độ phủ: content-svc GET /tests/practice-coverage; mức thành thạo học viên: analytics C10.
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
  /** Dạng câu Nghe: Part 1 (theo tranh), Part 2 (theo câu hỏi), Part 3/4 (dạng dùng chung, mỗi Part một dòng) và hội thoại nhiều người nói (Part 3) */
  formats?: { id: number; code: string; name: string; partId: number; partCode: string; byDifficulty: Counts }[];
};
type Mastery = { avg_mastery_pct: number; learners: number; n_answers: number };
type LearnerOverview = {
  parts: (Mastery & { part_id: number })[];
  grammar_topics: (Mastery & { topic_id: number })[];
};

/** Một lần gọi /generate/question (tối đa 20 câu hoặc 20 đoạn) */
type PlanItem = { label: string; questions: number; body: Record<string, unknown> };

const DIFFS: Diff[] = ["easy", "medium", "hard"];
const DIFF_LABEL: Record<Diff, string> = { easy: "Dễ", medium: "Trung bình", hard: "Khó" };
/** Chỉ tiêu mỗi mục chia theo độ khó */
const DIFF_SHARE: Record<Diff, number> = { easy: 0.3, medium: 0.4, hard: 0.3 };
/** 30 câu ≈ một chặng 3 task × 10 câu mà người học không gặp lại câu cũ */
const DEFAULT_TARGET = 30;
/** Một bài luyện theo dạng câu lấy 10 câu lẻ (Part 1/2) → chỉ tiêu mỗi dạng bằng một bài; Part 3/4 tính theo câu của dạng đó */
const FORMAT_TARGET = 10;
const MAX_PER_JOB = 20;
/** Mã "dạng" hội thoại nhiều người nói của Part 3 (content-svc practice-coverage): không phải question_format */
const MULTI_SPEAKER = "multi-speaker";
const WEAK = 50;
/** Dưới số câu trả lời này thì % trung bình chưa đáng tin (cùng ngưỡng với Tổng quan) */
const MIN_ANSWERS = 20;
/** Kho đích và nơi bấm của mọi lô gửi từ trang này (docs/api-contracts/ai-generation.md) */
const LOT_TARGET = { pool: "practice", source_page: "practice_pool" } as const;
const ONE_ANSWER =
  "Chỉ đúng MỘT đáp án đúng; các đáp án nhiễu phải sai rõ ràng về ngữ pháp hoặc nghĩa.";

/** Cách sinh theo Part. P1 cần ảnh (form sinh ngay trên trang); P5 sinh theo chủ đề ngữ pháp. */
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
        question_format: "grammar",
        style_notes: ONE_ANSWER,
        ...LOT_TARGET,
      },
    })),
  );
}

/**
 * Sinh bù một dạng câu Nghe. Part 2 sinh theo dạng; Part 1 theo tranh nên tải ảnh ở form Part 1 (không sinh được theo dạng).
 * Part 3/4 sinh theo nhóm: mỗi nhóm có ít nhất 1 câu đúng dạng (graphic: nhóm kèm hình; hội thoại nhiều người: nhóm
 * có đúng 3 người nói, cả 3 câu của nhóm đều tính vào dạng này).
 */
function planFormat(f: NonNullable<Coverage["formats"]>[number], target: number): PlanItem[] {
  const cfg = PART_GEN[f.partCode];
  if (!cfg || f.partCode === "P1") return [];
  const grouped = f.partCode === "P3" || f.partCode === "P4";
  const multiSpeaker = f.code === MULTI_SPEAKER;
  const perUnit = multiSpeaker ? cfg.perGroup : 1;
  return DIFFS.flatMap((d) =>
    chunks(Math.ceil(needFor(f.byDifficulty, target, d) / perUnit)).map((n) => ({
      label: `${f.name} · ${DIFF_LABEL[d]}`,
      questions: n * (grouped ? cfg.perGroup : 1),
      body: {
        exam_id: 1,
        part_id: f.partId,
        part_code: f.partCode,
        count: n,
        difficulty: d,
        ...(multiSpeaker
          ? { speaker_count: 3 }
          : f.code === "graphic"
            ? { with_graphic: true }
            : { question_format: f.code }),
        audio_config: { enabled: cfg.audio },
        style_notes: ONE_ANSWER,
        ...LOT_TARGET,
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
        ...LOT_TARGET,
      },
    }));
  });
}

export function PracticePool() {
  const [coverage, setCoverage] = useState<Coverage | null | undefined>(undefined);
  const [learners, setLearners] = useState<LearnerOverview | null>(null);
  const [target, setTarget] = useState(DEFAULT_TARGET);
  const [lotsKey, setLotsKey] = useState(0);
  const [p1Open, setP1Open] = useState(false);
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
  const formatRows = useMemo(
    () => (coverage?.formats ?? []).map((f) => ({ f, plan: planFormat(f, FORMAT_TARGET) })),
    [coverage],
  );
  const shortFormatRows = formatRows.filter(({ f }) => f.partCode === "P1" || f.partCode === "P2");
  const longFormatRows = formatRows.filter(({ f }) => f.partCode === "P3" || f.partCode === "P4");
  const allPlan = [...topicRows, ...partRows, ...formatRows].flatMap((r) => r.plan);
  const pending = coverage
    ? coverage.parts.reduce((s, p) => s + DIFFS.reduce((x, d) => x + (p.byDifficulty[d]?.pending ?? 0), 0), 0)
    : 0;

  const send = async (plan: PlanItem[]) => {
    setSending(true);
    let created = 0;
    let failed = 0;
    // Gửi lần lượt: ai-consumer xử lý từng lô một (prefetch 1), đóng trang thì lô đã gửi vẫn chạy
    for (const item of plan) {
      try {
        await fetchApi("/ai-svc/generate/question", {
          method: "POST",
          body: JSON.stringify(item.body),
          silent: true,
        });
        created++;
      } catch (e) {
        failed++;
        if (failed === 1) toast.error("Không gửi được yêu cầu sinh câu", { description: (e as ApiError).message });
      }
    }
    setSending(false);
    setLotsKey((k) => k + 1);
    if (created)
      toast.success(`Đã xếp hàng ${created} lô (~${sum(plan)} câu)`, {
        description: "AI sinh lần lượt từng lô; câu đạt kiểm tra vào Chờ duyệt.",
      });
  };

  const ask = (title: string, plan: PlanItem[]) => setConfirm({ title, plan });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <PageHeader
        title="Câu luyện tập"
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

      <LotsPanel pool="practice" reloadKey={lotsKey} onFinished={loadCoverage} />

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
                name={`Part ${p.code.slice(1)} · ${PART_NAMES[p.code as PartCode] ?? p.name}`}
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
                    ? { text: "Tải ảnh và sinh", onClick: () => setP1Open(true) }
                    : p.code === "P5"
                      ? { text: "Sinh theo chủ đề ở bảng trên" }
                      : undefined
                }
              />
            ))}
          </Section>
          {shortFormatRows.length > 0 && (
            <Section
              title="Dạng câu Nghe · Part 1 và 2"
              hint={`Học viên luyện theo dạng câu (Luyện tập → Listening, hoặc Năng lực → Nghe theo dạng câu); dạng dưới 3 câu thì không được gợi ý. Chỉ tiêu mỗi dạng ${FORMAT_TARGET} câu. Part 2 sinh theo dạng; Part 1 theo tranh nên tải ảnh ở bảng Part.`}
            >
              {shortFormatRows.map(({ f, plan }) => (
                <CoverageRow
                  key={`${f.partCode}-${f.id}`}
                  name={`Part ${f.partCode.slice(1)} · ${f.name}`}
                  counts={f.byDifficulty}
                  target={FORMAT_TARGET}
                  plan={plan}
                  disabled={sending}
                  onGenerate={() => ask(`Sinh bù dạng ${f.name}`, plan)}
                  note={f.partCode === "P1" ? { text: "Tải ảnh và sinh", onClick: () => setP1Open(true) } : undefined}
                />
              ))}
            </Section>
          )}
          {longFormatRows.length > 0 && (
            <Section
              title="Dạng câu Nghe · Part 3 và 4"
              hint={`Part 3 và 4 dùng chung bộ dạng câu, mỗi Part một dòng; bài luyện lấy trọn nhóm 3 câu có câu đúng dạng. Chỉ tiêu mỗi dạng ${FORMAT_TARGET} câu. Sinh theo nhóm: mỗi nhóm có ít nhất 1 câu đúng dạng (Graphic: nhóm kèm hình; Hội thoại 3 người: cả 3 câu của nhóm tính vào dòng này).`}
            >
              {longFormatRows.map(({ f, plan }) => (
                <CoverageRow
                  key={`${f.partCode}-${f.id}`}
                  name={`Part ${f.partCode.slice(1)} · ${f.name}`}
                  counts={f.byDifficulty}
                  target={FORMAT_TARGET}
                  plan={plan}
                  disabled={sending}
                  onGenerate={() => ask(`Sinh bù Part ${f.partCode.slice(1)} · ${f.name}`, plan)}
                />
              ))}
            </Section>
          )}
        </>
      )}

      <Sheet open={p1Open} onOpenChange={setP1Open}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Sinh câu Part 1</SheetTitle>
            <SheetDescription>Mỗi ảnh thành 1 câu, vào kho luyện tập ở trạng thái chờ duyệt.</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-4">
            <GenerateForm
              pool="practice"
              sourcePage="practice_pool"
              defaults={{ part: "P1" }}
              onCreated={() => {
                setP1Open(false);
                setLotsKey((k) => k + 1);
              }}
            />
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmModal
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.title ?? ""}
        description={
          confirm
            ? `AI sẽ sinh khoảng ${sum(confirm.plan)} câu qua ${confirm.plan.length} lô (≈ ${calls(confirm.plan)} lượt AI, ` +
              `key miễn phí khoảng 20 lượt / ngày / model, lô hết lượt thì dừng và sinh bù sau): ${confirm.plan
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

/** Lượt AI ước tính: sinh + giải thích RAG mỗi câu lẻ (cùng cách tính với form sinh) */
function calls(plan: PlanItem[]) {
  return plan.reduce((s, p) => s + estimateCalls(p.body.part_code as PartCode, Number(p.body.count) || 0, true), 0);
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
  note?: { text: string; href?: string; onClick?: () => void };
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
          note.onClick ? (
            <Button variant="outline" size="sm" disabled={disabled} onClick={note.onClick}>
              {note.text}
            </Button>
          ) : note.href ? (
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
