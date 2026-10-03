"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

import { PageHeader } from "@/components/lexgo/page-header";
import { GenerateForm, type GenerateDefaults } from "@/components/admin/generate/generate-form";
import { LotsPanel } from "@/components/admin/generate/lots-panel";
import { ExamCoverage, type ExamCoverageData, type GenerateLink } from "@/components/admin/exam-pool/exam-coverage";
import { fetchApi } from "@/lib/api";
import { PART_CODES, type PartCode } from "@/lib/content";
import type { SourcePage } from "@/lib/generate";

const DIFFS = ["easy", "medium", "hard"] as const;
const P7_FORMATS = ["single", "double", "triple"] as const;

/**
 * Kho đề thi (docs/phan_tich_sinh_bang_ai.md §4, §7): câu cho đề đo năng lực. Sinh bằng AI ở đây luôn vào kho đề;
 * câu AI kho đề phải được người duyệt xác nhận độ khó. Bảng độ phủ cho biết còn ráp được bao nhiêu Full test và
 * thiếu gì; nút "Sinh" trên bảng (hoặc từ trình dựng đề) điền sẵn form qua URL: `?part=P3&count=2&graphic=1&testId=…`.
 */
export function ExamPool() {
  const sp = useSearchParams();
  const pathname = usePathname();
  const [reloadKey, setReloadKey] = useState(0);
  const [coverage, setCoverage] = useState<ExamCoverageData | null | undefined>(undefined);

  const loadCoverage = useCallback(() => {
    fetchApi("/content-svc/tests/exam-coverage", { silent: true })
      .then((d: ExamCoverageData) => setCoverage(d))
      .catch(() => setCoverage(null));
  }, []);
  useEffect(loadCoverage, [loadCoverage]);

  const part = sp.get("part");
  const difficulty = sp.get("difficulty");
  const p7 = sp.get("p7");
  const defaults: GenerateDefaults = {
    part: PART_CODES.includes(part as PartCode) ? (part as PartCode) : undefined,
    topicId: Number(sp.get("topic")) || undefined,
    difficulty: DIFFS.includes(difficulty as (typeof DIFFS)[number]) ? (difficulty as (typeof DIFFS)[number]) : undefined,
    count: Number(sp.get("count")) || undefined,
    testId: sp.get("testId") ?? undefined,
    graphic: sp.get("graphic") === "1" || undefined,
    p7Format: P7_FORMATS.includes(p7 as (typeof P7_FORMATS)[number]) ? (p7 as (typeof P7_FORMATS)[number]) : undefined,
  };
  const from = (sp.get("from") as SourcePage | null) ?? (defaults.testId ? "test_builder" : "exam_pool");

  const linkFor = (l: GenerateLink) => {
    const q = new URLSearchParams({ part: l.part });
    if (l.count) q.set("count", String(l.count));
    if (l.graphic) q.set("graphic", "1");
    if (l.p7) q.set("p7", l.p7);
    return `${pathname}?${q}#generate`;
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        title="Kho đề thi"
        breadcrumb={[{ label: "Kho câu" }, { label: "Kho đề thi" }]}
        description="Câu dành cho đề đo năng lực (Full test, Mini tổng hợp). Học viên không luyện được các câu này."
      />
      <ExamCoverage data={coverage} onReload={loadCoverage} linkFor={linkFor} />
      <div id="generate" className="grid scroll-mt-20 items-start gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
        {/* key: đổi tham số trên URL (vd. bấm "Sinh" ở bảng độ phủ) thì form điền lại */}
        <GenerateForm
          key={sp.toString()}
          pool="exam"
          sourcePage={from}
          defaults={defaults}
          onCreated={() => setReloadKey((k) => k + 1)}
        />
        <LotsPanel
          pool={sp.get("lots") === "all" ? undefined : "exam"}
          reloadKey={reloadKey}
          onFinished={loadCoverage}
        />
      </div>
    </div>
  );
}
