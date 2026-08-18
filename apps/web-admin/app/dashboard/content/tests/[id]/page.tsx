"use client";

import * as React from "react";
import { useState, useMemo, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { fetchApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  TestMetadataPanel,
  TestMetadata,
  DEFAULT_DURATIONS,
} from "@/components/admin/content/test-form/test-metadata-panel";
import {
  QuestionBank,
  QuestionBankFilters,
} from "@/components/admin/content/test-form/question-bank";
import { QuestionPreviewModal } from "@/components/admin/content/test-form/question-preview-modal";

const QUESTION_LIMIT = 200;

// ── Helpers ────────────────────────────────────────────────────────────────────

async function fetchAllApprovedQuestions(): Promise<any[]> {
  const page1 = await fetchApi(
    `/content-svc/questions?limit=${QUESTION_LIMIT}&reviewStatus=approved&page=1`,
  ).catch(() => ({ data: [] }));

  let rows: any[] = Array.isArray(page1) ? page1 : page1?.data || [];
  const meta = page1?.meta;

  if (meta && meta.totalPages > 1) {
    const extraPages = Array.from(
      { length: meta.totalPages - 1 },
      (_, i) => i + 2,
    );
    const extras = await Promise.all(
      extraPages.map((p) =>
        fetchApi(
          `/content-svc/questions?limit=${QUESTION_LIMIT}&reviewStatus=approved&page=${p}`,
        ).catch(() => ({ data: [] })),
      ),
    );
    extras.forEach((r) => {
      const chunk = Array.isArray(r) ? r : r?.data || [];
      rows = [...rows, ...chunk];
    });
  }

  return rows;
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function TestFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const unwrappedParams = React.use(params);
  const isEditing = unwrappedParams.id !== "new";
  const testId = unwrappedParams.id;

  // ── Remote data ──────────────────────────────────────────────────────────────
  const [exams, setExams] = useState<any[]>([]);
  const [parts, setParts] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // ── Form metadata ────────────────────────────────────────────────────────────
  const [metadata, setMetadata] = useState<TestMetadata>({
    examId: "",
    title: "",
    type: "mini_test",
    duration: String(DEFAULT_DURATIONS["mini_test"]),
    difficulty: "medium",
    status: "draft",
    isAiGenerated: false,
    skill: "mixed",
  });

  const patchMetadata = useCallback((patch: Partial<TestMetadata>) => {
    setMetadata((prev) => ({ ...prev, ...patch }));
  }, []);

  // ── Selected question IDs ─────────────────────────────────────────────────────
  const [selected, setSelected] = useState<string[]>([]);

  const toggleQuestions = useCallback((ids: string[]) => {
    setSelected((prev) => {
      const allSelected = ids.every((id) => prev.includes(id));
      if (allSelected) {
        // Remove all
        return prev.filter((x) => !ids.includes(x));
      } else {
        // Add all missing
        const newIds = ids.filter((id) => !prev.includes(id));
        return [...prev, ...newIds];
      }
    });
  }, []);

  // ── Question bank filters ────────────────────────────────────────────────────
  const [bankFilters, setBankFilters] = useState<QuestionBankFilters>({
    skill: "all",
    partId: "all",
    difficulty: "all",
    search: "",
    page: 1,
  });

  const patchBankFilters = useCallback(
    (patch: Partial<QuestionBankFilters>) => {
      setBankFilters((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  // ── Preview Modal state ──────────────────────────────────────────────────────
  const [previewData, setPreviewData] = useState<any | null>(null);
  const [previewType, setPreviewType] = useState<"question" | "passage" | null>(
    null,
  );

  const openPreview = useCallback((data: any, type: "question" | "passage") => {
    setPreviewData(data);
    setPreviewType(type);
  }, []);

  // ── Derived ──────────────────────────────────────────────────────────────────
  const selectedQuestions = useMemo(
    () => questions.filter((q) => selected.includes(q.id)),
    [questions, selected],
  );

  // ── Load data ────────────────────────────────────────────────────────────────
  useEffect(() => {
    const basePromises: Promise<any>[] = [
      fetchApi("/content-svc/taxonomy/exams?limit=50").catch(() => ({
        data: [],
      })),
      fetchApi("/content-svc/taxonomy/parts").catch(() => []),
      fetchAllApprovedQuestions(),
    ];

    if (isEditing) {
      basePromises.push(
        fetchApi(`/content-svc/tests/${testId}`).catch(() => null),
      );
    }

    Promise.all(basePromises).then(([examsRes, partsRes, qData, testRes]) => {
      const examsData = Array.isArray(examsRes)
        ? examsRes
        : examsRes?.data || [];
      const partsData = Array.isArray(partsRes)
        ? partsRes
        : partsRes?.data || [];

      setExams(examsData);
      setParts(partsData);

      if (isEditing && testRes) {
        patchMetadata({
          examId: String(
            testRes.examId || testRes.exam?.id || examsData[0]?.id || "",
          ),
          title: testRes.title || "",
          type: testRes.type || "full_test",
          duration: String(
            testRes.durationMinutes ||
              DEFAULT_DURATIONS[testRes.type || "full_test"],
          ),
          difficulty: testRes.difficulty || "medium",
          status: testRes.status || "draft",
          isAiGenerated: testRes.isAiGenerated || false,
          skill: testRes.skill || "mixed",
        });

        const qIds = (testRes.questions || []).map((q: any) =>
          String(q.id || q.questionId),
        );
        setSelected(qIds);

        // Merge questions already in the test but not in the bank (e.g. approved→pending)
        const mergedQs = [...qData];
        (testRes.questions || []).forEach((eq: any) => {
          if (
            !mergedQs.find(
              (q) => String(q.id) === String(eq.id || eq.questionId),
            )
          ) {
            mergedQs.push(eq);
          }
        });
        setQuestions(mergedQs);
      } else {
        setQuestions(qData);
        if (examsData.length > 0) {
          patchMetadata({ examId: String(examsData[0].id) });
        }
      }

      setLoading(false);
    });
  }, [isEditing, testId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Submit ───────────────────────────────────────────────────────────────────
  const submit = async () => {
    const {
      examId,
      title,
      type,
      duration,
      difficulty,
      status,
      isAiGenerated,
      skill,
    } = metadata;
    if (title.trim().length < 4)
      return setError("Tiêu đề đề thi tối thiểu 4 ký tự");
    if (!selected.length) return setError("Chọn ít nhất 1 câu hỏi cho đề");
    if (!examId) return setError("Vui lòng chọn Exam");
    setError("");
    setSaving(true);

    const metadataPayload = {
      examId: Number(examId),
      title: title.trim(),
      type,
      durationMinutes: Number(duration) || DEFAULT_DURATIONS[type],
      difficulty,
      isAiGenerated,
      skill,
    };

    try {
      if (isEditing) {
        await fetchApi(`/content-svc/tests/${testId}`, {
          method: "PATCH",
          body: JSON.stringify(metadataPayload),
        });

        try {
          await fetchApi(`/content-svc/tests/${testId}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status }),
          });
        } catch (e) {
          console.warn("Status sync issue:", e);
        }

        // Sync questions: remove, add, reorder
        const detail = await fetchApi(`/content-svc/tests/${testId}`);
        const previousIds: string[] = (detail.questions || []).map((q: any) =>
          String(q.id || q.questionId),
        );

        const toRemove = previousIds.filter((id) => !selected.includes(id));
        for (const qid of toRemove) {
          await fetchApi(`/content-svc/tests/${testId}/questions/${qid}`, {
            method: "DELETE",
          });
        }

        const toAdd = selected.filter((id) => !previousIds.includes(id));
        if (toAdd.length > 0) {
          await fetchApi(`/content-svc/tests/${testId}/questions`, {
            method: "POST",
            body: JSON.stringify({ questionIds: toAdd }),
          });
        }

        if (selected.length > 0) {
          await fetchApi(`/content-svc/tests/${testId}/questions/reorder`, {
            method: "PATCH",
            body: JSON.stringify({
              orders: selected.map((id, idx) => ({
                questionId: id,
                orderNo: idx + 1,
              })),
            }),
          });
        }
      } else {
        const created = await fetchApi("/content-svc/tests", {
          method: "POST",
          body: JSON.stringify(metadataPayload),
        });

        if (created?.id) {
          if (status !== "draft") {
            await fetchApi(`/content-svc/tests/${created.id}/status`, {
              method: "PATCH",
              body: JSON.stringify({ status }),
            }).catch(console.error);
          }
          if (selected.length > 0) {
            await fetchApi(`/content-svc/tests/${created.id}/questions`, {
              method: "POST",
              body: JSON.stringify({ questionIds: selected }),
            });
            await fetchApi(
              `/content-svc/tests/${created.id}/questions/reorder`,
              {
                method: "PATCH",
                body: JSON.stringify({
                  orders: selected.map((id, idx) => ({
                    questionId: id,
                    orderNo: idx + 1,
                  })),
                }),
              },
            );
          }
        }
      }

      router.push("/dashboard/content/tests");
    } catch (e: any) {
      setError(`Có lỗi xảy ra: ${e.message}`);
    } finally {
      setSaving(false);
    }
  };

  // ── Render ───────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="p-10 text-center text-slate-500 animate-pulse">
        Đang tải dữ liệu...
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isEditing ? "Chỉnh sửa đề thi" : "Tạo đề thi"}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isEditing
              ? "Cập nhật thông tin và danh sách câu hỏi của đề thi"
              : "Khai báo thông tin đề rồi chọn câu hỏi đã duyệt từ ngân hàng"}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => router.back()}
          className="text-[13px] h-8 bg-white"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" /> Quay lại
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[360px_1fr] items-start">
        {/* Left: metadata + selected list */}
        <TestMetadataPanel
          exams={exams}
          parts={parts}
          isEditing={isEditing}
          metadata={metadata}
          onMetadataChange={patchMetadata}
          selectedCount={selected.length}
          selectedQuestions={selectedQuestions}
          onClearAll={() => setSelected([])}
          onToggleQuestions={toggleQuestions}
          onSubmit={submit}
          saving={saving}
          error={error}
        />

        {/* Right: question bank */}
        <QuestionBank
          examId={metadata.examId}
          allQuestions={questions}
          parts={parts}
          filters={bankFilters}
          onFiltersChange={patchBankFilters}
          selected={selected}
          onToggle={toggleQuestions}
          onPreview={openPreview}
        />
      </div>

      <QuestionPreviewModal
        open={!!previewData}
        onOpenChange={(open) => !open && setPreviewData(null)}
        data={previewData}
        type={previewType}
      />
    </div>
  );
}
