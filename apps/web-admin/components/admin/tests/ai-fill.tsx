"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { CraneIcon } from "@/components/lexgo/crane-icon";
import { ConfirmModal } from "@/components/admin/content/shared/confirm-modal";
import { LotsPanel } from "@/components/admin/generate/lots-panel";
import { ApiError, fetchApi } from "@/lib/api";
import type { Part, PartCode, QuestionPool } from "@/lib/content";
import { createBatch, estimateCalls, listLots, splitByDifficulty } from "@/lib/generate";
import type { MissingLot } from "./types";

const MAX_UNITS = 20; // mỗi lô tối đa 20 câu / nhóm, khớp form sinh
const LISTENING: PartCode[] = ["P1", "P2", "P3", "P4"];
const GROUP_SIZE: Partial<Record<PartCode, number>> = { P3: 3, P4: 3, P6: 4 };

function describe(m: MissingLot) {
  const what =
    m.p7Format === "single"
      ? `bài đơn ${m.questionsPerGroup} câu`
      : m.p7Format === "double"
        ? "bộ đôi"
        : m.p7Format === "triple"
          ? "bộ ba"
          : `${["P1", "P2", "P5"].includes(m.part) ? "câu" : "nhóm"}${m.graphic ? " có hình" : ""}`;
  return `Part ${m.part.slice(1)} · ${m.units} ${what}`;
}

/** Thân yêu cầu cho từng lô: chia theo độ khó (đề trải đủ Dễ / Vừa / Khó), mỗi lô tối đa 20 đơn vị. Part 1 cần ảnh nên bỏ. */
function lotBodies(missing: MissingLot[], partIds: Map<string, number>, pool: QuestionPool) {
  const bodies: Record<string, unknown>[] = [];
  for (const m of missing) {
    const partId = partIds.get(m.part);
    if (m.part === "P1" || !partId) continue;
    const isGroup = !["P2", "P5"].includes(m.part);
    for (const [difficulty, n] of splitByDifficulty(m.units)) {
      for (let left = n; left > 0; left -= MAX_UNITS) {
        bodies.push({
          exam_id: 1,
          part_id: partId,
          part_code: m.part,
          difficulty,
          count: Math.min(MAX_UNITS, left),
          ...(isGroup
            ? { questions_per_passage: m.questionsPerGroup ?? GROUP_SIZE[m.part] ?? (m.p7Format === "single" ? 3 : 5) }
            : {}),
          passage_format: m.p7Format ?? "single",
          with_graphic: !!m.graphic,
          question_format: null,
          audio_config: { enabled: LISTENING.includes(m.part) },
          rag_explanation: true,
          pool,
        });
      }
    }
  }
  return bodies;
}

/**
 * Tạo đề bằng AI (docs/phan_tich_sinh_bang_ai.md §7): phần còn thiếu so với khung (đã trừ những gì Tự lấp lấy được
 * nếu bấm Tự lấp trước) thành một đợt nhiều lô gắn với đề. Câu sinh ra vào Chờ duyệt; duyệt xong bấm Tự lấp để ráp.
 */
export function AiFill({
  testId,
  pool,
  missing,
}: {
  testId: string;
  pool: QuestionPool;
  missing: MissingLot[];
}) {
  const [partIds, setPartIds] = useState<Map<string, number>>(new Map());
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [hasLots, setHasLots] = useState(false);
  const [lotsKey, setLotsKey] = useState(0);

  useEffect(() => {
    fetchApi("/content-svc/taxonomy/parts", { silent: true })
      .then((ps: Part[]) => setPartIds(new Map(ps.map((p) => [p.code, p.id]))))
      .catch(() => {});
    listLots(undefined, 1, testId)
      .then((l) => setHasLots(l.length > 0))
      .catch(() => {});
  }, [testId]);

  const bodies = lotBodies(missing, partIds, pool);
  const calls = bodies.reduce(
    (s, b) => s + estimateCalls(b.part_code as PartCode, b.count as number, true),
    0,
  );
  const needsPhotos = missing.find((m) => m.part === "P1");

  const send = async () => {
    setSending(true);
    try {
      const res = await createBatch(testId, bodies);
      toast.success(`Đã đặt ${res.job_ids.length} lô cho đề này`, {
        description: "AI sinh lần lượt trong nền. Duyệt câu xong thì bấm Tự lấp khung để ráp vào đề.",
      });
      setHasLots(true);
      setLotsKey((k) => k + 1);
    } catch (e) {
      toast.error("Không đặt được đợt sinh", { description: (e as ApiError).message });
    } finally {
      setSending(false);
    }
  };

  if (!missing.length && !hasLots) return null;
  return (
    <>
      {missing.length > 0 && (
        <section className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-[13px]">
          <h2 className="flex items-center gap-1.5 text-sm font-bold">
            <CraneIcon className="size-4 text-secondary" /> Sinh phần thiếu bằng AI
          </h2>
          <p className="text-xs text-muted-foreground">
            Bấm Tự lấp khung trước để dùng câu sẵn có; phần còn thiếu dưới đây được sinh thành một đợt, chia đủ Dễ /
            Vừa / Khó.
          </p>
          <ul className="flex flex-col gap-0.5">
            {missing.map((m) => (
              <li key={describe(m)} className={m.part === "P1" ? "text-muted-foreground" : ""}>
                {describe(m)}
              </li>
            ))}
          </ul>
          {needsPhotos && (
            <p className="text-xs text-muted-foreground">
              Part 1 cần ảnh nên không sinh tự động:{" "}
              <Link
                className="underline"
                href={`/dashboard/content/exam-pool?part=P1&count=${needsPhotos.units}&testId=${testId}`}
              >
                chọn ảnh ở trang Câu cho đề thi
              </Link>
              .
            </p>
          )}
          <Button size="sm" disabled={!bodies.length || sending} onClick={() => setConfirm(true)}>
            {sending && <Loader2 className="animate-spin" />}
            Đặt {bodies.length} lô (≈ {calls} lượt AI)
          </Button>
        </section>
      )}
      {hasLots && <LotsPanel testId={testId} reloadKey={lotsKey} />}
      <ConfirmModal
        open={confirm}
        onOpenChange={setConfirm}
        title="Sinh phần thiếu của đề bằng AI"
        description={`Đặt ${bodies.length} lô (≈ ${calls} lượt AI) vào ${pool === "exam" ? "kho đề thi" : "kho luyện tập"}: ${missing
          .filter((m) => m.part !== "P1")
          .map(describe)
          .join("; ")}. Với key AI miễn phí, đợt lớn có thể phải chạy qua nhiều ngày.`}
        confirmText="Đặt lô"
        variant="default"
        onConfirm={send}
      />
    </>
  );
}
