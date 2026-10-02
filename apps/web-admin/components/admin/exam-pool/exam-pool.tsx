"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";

import { PageHeader } from "@/components/lexgo/page-header";
import { GenerateForm, type GenerateDefaults } from "@/components/admin/generate/generate-form";
import { LotsPanel } from "@/components/admin/generate/lots-panel";
import { PART_CODES, type PartCode } from "@/lib/content";
import type { SourcePage } from "@/lib/generate";

const DIFFS = ["easy", "medium", "hard"] as const;

/**
 * Kho đề thi (docs/phan_tich_sinh_bang_ai.md §4): câu cho đề đo năng lực. Sinh bằng AI ở đây luôn vào kho đề;
 * câu AI kho đề phải được người duyệt xác nhận độ khó. Mở từ trình dựng đề: `?part=P3&count=2&testId=…`.
 * Độ phủ theo khung đề (đủ ráp bao nhiêu Full test) làm ở giai đoạn 3.
 */
export function ExamPool() {
  const sp = useSearchParams();
  const [reloadKey, setReloadKey] = useState(0);

  const part = sp.get("part");
  const difficulty = sp.get("difficulty");
  const defaults: GenerateDefaults = {
    part: PART_CODES.includes(part as PartCode) ? (part as PartCode) : undefined,
    topicId: Number(sp.get("topic")) || undefined,
    difficulty: DIFFS.includes(difficulty as (typeof DIFFS)[number]) ? (difficulty as (typeof DIFFS)[number]) : undefined,
    count: Number(sp.get("count")) || undefined,
    testId: sp.get("testId") ?? undefined,
  };
  const from = (sp.get("from") as SourcePage | null) ?? (defaults.testId ? "test_builder" : "exam_pool");

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        title="Kho đề thi"
        breadcrumb={[{ label: "Kho câu" }, { label: "Kho đề thi" }]}
        description="Câu dành cho đề đo năng lực (Full test, Mini tổng hợp). Học viên không luyện được các câu này."
      />
      <div className="grid items-start gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
        {/* key: đổi tham số trên URL (vd. bấm "Sinh phần thiếu" khác) thì form điền lại */}
        <GenerateForm
          key={sp.toString()}
          pool="exam"
          sourcePage={from}
          defaults={defaults}
          onCreated={() => setReloadKey((k) => k + 1)}
        />
        <LotsPanel pool={sp.get("lots") === "all" ? undefined : "exam"} reloadKey={reloadKey} />
      </div>
    </div>
  );
}
