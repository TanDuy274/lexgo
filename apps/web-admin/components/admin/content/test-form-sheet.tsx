"use client";

import * as React from "react";
import { useState, useEffect } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DifficultyBadge } from "./badges";
import { Label } from "@/components/ui/label";
import { AdminPagination } from "@/components/admin/content/admin-pagination";
import { Test } from "./tests-table";
import { fetchApi } from "@/lib/api";
import { QuestionFormSheet } from "./question-form-sheet";
import {
  Search,
  Plus,
  CheckCircle,
  HelpCircle,
  ArrowLeft,
  ArrowRight,
  Sparkles,
  ClipboardList,
  AlertTriangle,
  Bookmark,
  Eye,
} from "lucide-react";

interface TestFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingItem: Test | null;
  onSubmit: (data: Partial<Test>) => Promise<void>;
  exams: any[];
}

export function TestFormSheet({
  open,
  onOpenChange,
  editingItem,
  onSubmit,
  exams,
}: TestFormSheetProps) {
  // ─── Step Management ─────────────────────────────────────────────
  // step = 0: Metadata
  // step = 1..N: Parts 1..N (dynamic based on selected exam)
  // step = N+1: Review & Save
  const [step, setStep] = useState(0);

  // ─── Form Data State ─────────────────────────────────────────────
  const [formData, setFormData] = useState<Partial<Test>>({
    title: "",
    examId: undefined,
    type: "full_test", // Admin only creates full_test; mini/part_practice are system-generated
    durationMinutes: 120,
    isAiGenerated: false,
    status: "draft",
    questionIds: [] as string[],
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [parts, setParts] = useState<any[]>([]);
  const [questionTypes, setQuestionTypes] = useState<any[]>([]);
  const [passages, setPassages] = useState<any[]>([]);

  // ─── Question Selector States ────────────────────────────────────
  const [pageQuestions, setPageQuestions] = useState<any[]>([]);
  const [selectedQuestionsPool, setSelectedQuestionsPool] = useState<any[]>([]);
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [pickerPage, setPickerPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // ─── Nested Question Creation Sheet ──────────────────────────────
  const [isNewQuestionOpen, setIsNewQuestionOpen] = useState(false);

  // ─── Quick Question Preview ───────────────────────────────────────
  const [previewQuestion, setPreviewQuestion] = useState<any | null>(null);

  // ─── Fetch question-types & passages once opened ────────────────
  useEffect(() => {
    if (!open) return;
    Promise.all([
      fetchApi("/content-svc/taxonomy/question-types"),
      fetchApi("/content-svc/passages"),
    ])
      .then(([qtData, passagesData]) => {
        setQuestionTypes(qtData || []);
        setPassages(passagesData?.data || passagesData || []);
      })
      .catch((err) =>
        console.error("Failed to load metadata in Test Wizard", err),
      );
  }, [open]);

  // ─── Fetch parts dynamically when examId changes ─────────────────
  useEffect(() => {
    if (!open || !formData.examId) return;
    fetchApi(`/content-svc/taxonomy/parts?examId=${formData.examId}`)
      .then((partsData: any) => {
        const rawParts = Array.isArray(partsData)
          ? partsData
          : partsData?.data || [];
        const sortedParts = [...rawParts].sort((a: any, b: any) => {
          const getNum = (code: string) =>
            parseInt(code.replace(/\D/g, "")) || 0;
          return getNum(a.code) - getNum(b.code);
        });
        setParts(sortedParts);
        // Reset to step 0 if step is out of range for new exam
        setStep((s) => (s > sortedParts.length + 1 ? 0 : s));
      })
      .catch((err) => console.error("Failed to load parts for exam", err));
  }, [open, formData.examId]);

  // Total steps: 0 (metadata) + parts.length + 1 (review)
  const reviewStep = parts.length + 1;

  // Current Part based on step index (dynamic, not hardcoded to 7)
  const currentPart =
    step >= 1 && step <= parts.length ? parts[step - 1] : null;

  // Compute target total questions from parts data (not hardcoded)
  const targetTotalQuestions = parts.reduce(
    (sum: number, p: any) => sum + (p.standardQuestionCount || 0),
    0,
  );

  // Detect Group Question (Passage) Part — parts where questions belong to passages
  const isGroupPart =
    currentPart &&
    (String(currentPart.code || "").match(/^P(3|4|6|7)$/i) ||
      String(currentPart.code || "").match(/part(3|4|6|7)/i) ||
      String(currentPart.name || "").match(/part\s*(3|4|6|7)/i));

  // Reset picker page when search term or part changes
  useEffect(() => {
    setPickerPage(1);
  }, [currentPart?.id, searchTerm]);

  // Server-side search for questions in the current part
  useEffect(() => {
    if (!open || !currentPart?.id) return;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      const limit = 10;
      const params = new URLSearchParams({
        limit: limit.toString(),
        page: pickerPage.toString(),
        partId: currentPart.id.toString(),
        reviewStatus: "approved", // Only show approved questions in the test builder
      });
      if (searchTerm.trim()) params.set("search", searchTerm.trim());

      setIsLoadingQuestions(true);
      fetchApi(`/content-svc/questions?${params.toString()}`)
        .then((res: any) => {
          const fetched: any[] = Array.isArray(res) ? res : res?.data || [];
          const meta = res?.meta || {};
          setTotalPages(meta.totalPages || 1);

          // Set current page questions
          setPageQuestions(fetched);

          // Cache all fetched questions in the selectedQuestionsPool so we have their details if selected
          setSelectedQuestionsPool((prev) => {
            const pool = [...prev];
            fetched.forEach((q) => {
              if (!pool.some((x) => x.id === q.id)) pool.push(q);
            });
            return pool;
          });
        })
        .catch((err) => {
          if (!controller.signal.aborted)
            console.error("Failed to fetch questions for wizard step", err);
        })
        .finally(() => setIsLoadingQuestions(false));
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, currentPart?.id, searchTerm, pickerPage]);

  // Load detailed test information (including questions relation) when editing
  useEffect(() => {
    const loadTestDetails = async () => {
      if (open && editingItem?.id) {
        try {
          const detail = await fetchApi(`/content-svc/tests/${editingItem.id}`);
          const qIds = (detail.questions || []).map(
            (q: any) => q.id || q.questionId,
          );

          // Destructure out relation fields before spreading into formData —
          // we don't want full question objects in form state (causes 413 on PATCH)
          const { questions: _qs, exam: _ex, ...detailMeta } = detail;

          setFormData({
            ...detailMeta,
            type: "full_test", // Admin only creates/edits full_test
            questionIds: qIds,
          });

          // Hydrate selected questions pool
          setSelectedQuestionsPool((prev) => {
            const pool = [...prev];
            (detail.questions || []).forEach((q: any) => {
              if (!pool.some((x) => x.id === q.id)) {
                pool.push(q);
              }
            });
            return pool;
          });
        } catch (error) {
          console.error("Failed to fetch test details", error);
          setFormData({ ...editingItem, type: "full_test" });
        }
      } else if (open) {
        setFormData({
          title: "",
          examId: exams?.[0]?.id || undefined,
          type: "full_test",
          durationMinutes: 120,
          isAiGenerated: false,
          status: "draft",
          questionIds: [] as string[],
        });
        setStep(0); // Reset to Metadata step
        setPageQuestions([]); // Clear current page questions
        setSelectedQuestionsPool([]); // Clear selected pool
      }
    };
    loadTestDetails();
  }, [editingItem, open, exams]);

  // Synchronize examId default once exams load if not set yet
  useEffect(() => {
    if (open && !formData.examId && exams && exams.length > 0) {
      setFormData((prev) => ({
        ...prev,
        examId: Number(exams[0].id),
      }));
    }
  }, [open, exams, formData.examId]);

  // ─── Question Helper Logic ───────────────────────────────────────
  const selectedIdsSet = new Set(formData.questionIds || []);

  const toggleQuestion = (id: string) => {
    const current = formData.questionIds || [];
    if (selectedIdsSet.has(id)) {
      setFormData({
        ...formData,
        questionIds: current.filter((x) => x !== id),
      });
    } else {
      setFormData({ ...formData, questionIds: [...current, id] });
    }
  };

  // Count selected questions for a given part
  const getSelectedCountForPart = (partId: number) => {
    return selectedQuestionsPool.filter(
      (q) =>
        Number(q.partId ?? q.part?.id) === Number(partId) &&
        selectedIdsSet.has(q.id),
    ).length;
  };

  // Selected questions in the current part
  const selectedQuestionsInPart = selectedQuestionsPool.filter(
    (q) =>
      Number(q.partId ?? q.part?.id) === Number(currentPart?.id) &&
      selectedIdsSet.has(q.id),
  );

  // Group questions by passage (for grouped parts)
  const groupedQuestions: { passage: any; questions: any[] }[] = [];
  const standaloneQuestions: any[] = [];

  pageQuestions.forEach((q) => {
    const passage = q.passage;
    if (passage && passage.id) {
      let group = groupedQuestions.find((g) => g.passage.id === passage.id);
      if (!group) {
        group = { passage, questions: [] };
        groupedQuestions.push(group);
      }
      if (!group.questions.some((x) => x.id === q.id)) {
        group.questions.push(q);
      }
    } else {
      if (!standaloneQuestions.some((x) => x.id === q.id)) {
        standaloneQuestions.push(q);
      }
    }
  });

  // Toggle all questions in a passage
  const togglePassageQuestions = (passageId: string, questions: any[]) => {
    const qIdsInPassage = questions.map((q) => q.id);
    const allSelected = qIdsInPassage.every((id) => selectedIdsSet.has(id));
    const current = formData.questionIds || [];
    if (allSelected) {
      setFormData({
        ...formData,
        questionIds: current.filter((id) => !qIdsInPassage.includes(id)),
      });
    } else {
      const nextIds = [...current];
      qIdsInPassage.forEach((id) => {
        if (!nextIds.includes(id)) nextIds.push(id);
      });
      setFormData({ ...formData, questionIds: nextIds });
    }
  };

  // Auto-fill: randomly pick unselected questions/passages to reach the part target
  const autoFillPart = () => {
    if (!currentPart) return;
    const target = currentPart.standardQuestionCount || 0;
    const current = formData.questionIds || [];
    let nextIds = [...current];

    if (isGroupPart) {
      // For grouped parts: pick whole passages until the question target is reached
      const unselectedGroups = groupedQuestions.filter(
        (gp) => !gp.questions.every((q) => nextIds.includes(q.id)),
      );
      const shuffled = [...unselectedGroups].sort(() => Math.random() - 0.5);
      let filled = getSelectedCountForPart(currentPart.id);
      for (const gp of shuffled) {
        if (filled >= target) break;
        gp.questions.forEach((q) => {
          if (!nextIds.includes(q.id)) nextIds.push(q.id);
        });
        filled += gp.questions.length;
      }
    } else {
      // For standalone parts: pick individual questions
      const unselected = standaloneQuestions.filter(
        (q) => !nextIds.includes(q.id),
      );
      const shuffled = [...unselected].sort(() => Math.random() - 0.5);
      let filled = getSelectedCountForPart(currentPart.id);
      for (const q of shuffled) {
        if (filled >= target) break;
        nextIds.push(q.id);
        filled++;
      }
    }
    setFormData({ ...formData, questionIds: nextIds });
  };

  // Clear all selected questions for the current part
  const clearPart = () => {
    if (!currentPart) return;
    const partQIds = new Set(selectedQuestionsInPart.map((q) => q.id));
    setFormData({
      ...formData,
      questionIds: (formData.questionIds || []).filter(
        (id) => !partQIds.has(id),
      ),
    });
  };

  // For the right panel: group selected questions by passage (grouped parts)
  const selectedGroupedInPart: { passage: any; questions: any[] }[] = [];
  const selectedStandaloneInPart: any[] = [];
  if (isGroupPart) {
    // We group selected questions in this part
    selectedQuestionsInPart.forEach((q) => {
      const passage = q.passage;
      if (passage && passage.id) {
        let group = selectedGroupedInPart.find(
          (g) => g.passage.id === passage.id,
        );
        if (!group) {
          group = { passage, questions: [] };
          selectedGroupedInPart.push(group);
        }
        if (!group.questions.some((x) => x.id === q.id)) {
          group.questions.push(q);
        }
      }
    });
  } else {
    selectedQuestionsInPart.forEach((q) => {
      if (!selectedStandaloneInPart.some((x) => x.id === q.id)) {
        selectedStandaloneInPart.push(q);
      }
    });
  }

  // Nested handler for creating a new question inline from within the wizard
  const handleCreateNewQuestion = async (newQData: Partial<any>) => {
    try {
      const created: any = await fetchApi("/content-svc/questions", {
        method: "POST",
        body: JSON.stringify(newQData),
      });

      // Auto-add the new question to the selected set and the cached pool.
      setPageQuestions((prev) => [
        created,
        ...prev.filter((q) => q.id !== created.id),
      ]);
      setSelectedQuestionsPool((prev) => [
        created,
        ...prev.filter((q) => q.id !== created.id),
      ]);
      setFormData((prev) => ({
        ...prev,
        questionIds: [...(prev.questionIds || []), created.id],
      }));
    } catch (e) {
      console.error(e);
      alert("Failed to create question.");
    }
  };

  // Submit Test
  const handleSaveTest = async () => {
    if (!formData.title?.trim()) {
      alert("Please enter a Test Title (Step 0).");
      setStep(0);
      return;
    }
    if (!formData.examId || isNaN(Number(formData.examId))) {
      alert("Please select an Exam (Step 0).");
      setStep(0);
      return;
    }

    // Check if any parts have a question count mismatch
    const missingParts: string[] = [];
    parts.forEach((p) => {
      const count = getSelectedCountForPart(p.id);
      const target = p.standardQuestionCount || 0;
      if (count < target) {
        missingParts.push(`${p.name} (missing ${target - count})`);
      } else if (count > target) {
        missingParts.push(`${p.name} (${count - target} extra)`);
      }
    });

    if (missingParts.length > 0) {
      const confirmMsg = `The following parts have a non-standard question count:\n${missingParts.map((m) => `- ${m}`).join("\n")}\n\nSave anyway?`;
      if (!confirm(confirmMsg)) return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit({
        ...formData,
        examId: Number(formData.examId),
        durationMinutes: Number(formData.durationMinutes || 120),
      });
      onOpenChange(false);
    } catch (err) {
      console.error("Failed to submit test:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedExam = exams?.find(
    (e: any) => Number(e.id) === Number(formData.examId),
  );
  const examLabel =
    selectedExam?.name ?? (parts.length > 0 ? "Exam" : "Select an Exam");

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          className="w-full h-dvh max-h-dvh p-0 flex flex-col border-l border-slate-200 bg-slate-50/95 backdrop-blur-md overflow-hidden"
          style={{ maxWidth: "min(1280px, 95vw)" }}
        >
          {/* Header */}
          <div className="p-4 border-b bg-white flex justify-between items-center shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-tr from-indigo-500 to-indigo-600 flex items-center justify-center text-white shadow-md">
                <ClipboardList className="h-4 w-4" />
              </div>
              <div>
                <SheetTitle className="text-lg font-bold text-slate-800">
                  {editingItem ? "Edit Full Test" : "Create Full Test"}
                </SheetTitle>
                <p className="text-xs text-slate-400">
                  {examLabel}
                  {targetTotalQuestions > 0
                    ? ` — ${targetTotalQuestions} questions, ${parts.length} parts`
                    : ""}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 mr-8">
              <Button
                type="button"
                onClick={handleSaveTest}
                disabled={isSubmitting}
                className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer h-8 text-xs font-bold px-4"
              >
                {isSubmitting
                  ? "Saving..."
                  : editingItem
                    ? "Save Changes"
                    : "Create Test"}
              </Button>
            </div>
          </div>

          {/* Main Workspace Layout */}
          <div className="flex-1 min-h-0 flex">
            {/* Sidebar: Wizard steps tracker */}
            <div className="w-64 border-r bg-white/70 flex flex-col p-3 gap-1 shrink-0 overflow-y-auto">
              <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider mb-2 px-2">
                Setup Steps
              </span>

              <button
                onClick={() => setStep(0)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
                  step === 0
                    ? "bg-indigo-600 text-white shadow-md"
                    : "text-slate-600 hover:bg-slate-100/70"
                }`}
              >
                <Bookmark className="h-3.5 w-3.5" />
                0. Metadata
              </button>

              {parts.length === 0 && (
                <p className="text-[10px] text-slate-400 italic px-3 py-2">
                  Select an Exam to see parts.
                </p>
              )}

              {parts.map((p, idx) => {
                const selectedCount = getSelectedCountForPart(p.id);
                const target = p.standardQuestionCount || 0;
                const isDone = target > 0 && selectedCount === target;

                return (
                  <button
                    key={p.id}
                    onClick={() => setStep(idx + 1)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                      step === idx + 1
                        ? "bg-indigo-600 text-white shadow-md"
                        : "text-slate-600 hover:bg-slate-100/70"
                    }`}
                  >
                    <span className="truncate flex items-center gap-1.5">
                      {isDone ? (
                        <span className="h-2 w-2 rounded-full bg-emerald-500 border border-emerald-600 animate-pulse" />
                      ) : (
                        <span className="h-2 w-2 rounded-full bg-slate-300" />
                      )}
                      {p.name || `Part ${idx + 1}`}
                    </span>

                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        step === idx + 1
                          ? "bg-indigo-700 text-white"
                          : isDone
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-100"
                            : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {`${selectedCount}/${target}`}
                    </span>
                  </button>
                );
              })}

              <button
                onClick={() => setStep(reviewStep)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 mt-auto transition-all cursor-pointer ${
                  step === reviewStep
                    ? "bg-indigo-600 text-white shadow-md"
                    : "text-slate-600 hover:bg-slate-100/70"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                8. Review & Save
              </button>
            </div>

            {/* Panel Right: Content for current step */}
            <div className="flex-1 flex flex-col justify-between min-w-0 bg-slate-50/50 h-full">
              {/* Step 0: Metadata Configuration */}
              {/* Step 0: Metadata Configuration */}
              {step === 0 && (
                <div className="flex-1 min-h-0 overflow-y-auto p-6 md:p-8 flex flex-col justify-center items-center">
                  <div className="w-full max-w-2xl space-y-6 my-auto">
                    {/* Welcome / Step Intro Banner */}
                    <div className="space-y-1">
                      <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-indigo-600" />
                        General Information
                      </h2>
                      <p className="text-xs text-slate-500">
                        Set up the core settings and metadata for this test
                        before adding questions.
                      </p>
                    </div>

                    {/* Main Card */}
                    <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm space-y-5">
                      <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
                        <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                          Test Details
                        </h3>
                        <span className="text-[10px] font-semibold text-indigo-600 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded-full">
                          Step 1 of {reviewStep}
                        </span>
                      </div>

                      {/* Title Field */}
                      <div className="space-y-1.5">
                        <Label
                          htmlFor="title"
                          className="text-xs font-semibold text-slate-700 flex items-center justify-between"
                        >
                          <span>
                            Test Title <span className="text-rose-500">*</span>
                          </span>
                        </Label>
                        <Input
                          id="title"
                          value={formData.title || ""}
                          onChange={(e) =>
                            setFormData({ ...formData, title: e.target.value })
                          }
                          placeholder="e.g., ETS TOEIC 2026 Test 1"
                          className="h-10 text-sm bg-slate-50/50 border-slate-200 focus:bg-white transition-all placeholder:text-slate-400"
                          required
                        />
                      </div>

                      {/* Exam & Duration Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label
                            htmlFor="exam"
                            className="text-xs font-semibold text-slate-700"
                          >
                            Target Exam <span className="text-rose-500">*</span>
                          </Label>
                          <select
                            id="exam"
                            value={formData.examId || ""}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                examId: e.target.value
                                  ? Number(e.target.value)
                                  : undefined,
                              })
                            }
                            className="flex h-10 w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-1 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
                            required
                          >
                            <option value="">-- Select Exam --</option>
                            {exams?.map((exam) => (
                              <option key={exam.id} value={exam.id}>
                                {exam.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <Label
                            htmlFor="duration"
                            className="text-xs font-semibold text-slate-700"
                          >
                            Duration (Minutes){" "}
                            <span className="text-rose-500">*</span>
                          </Label>
                          <Input
                            id="duration"
                            type="number"
                            value={formData.durationMinutes || 120}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                durationMinutes: Number(e.target.value),
                              })
                            }
                            placeholder="120"
                            className="h-10 text-sm bg-slate-50/50 border-slate-200 focus:bg-white transition-all"
                            required
                          />
                        </div>
                      </div>

                      {/* Status Field */}
                      <div className="space-y-1.5">
                        <Label
                          htmlFor="status"
                          className="text-xs font-semibold text-slate-700"
                        >
                          Publishing Status{" "}
                          <span className="text-rose-500">*</span>
                        </Label>
                        <select
                          id="status"
                          value={formData.status || "draft"}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              status: e.target.value as any,
                            })
                          }
                          className="flex h-10 w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-1 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
                          required
                        >
                          <option value="draft">Draft</option>
                          <option value="published">Published</option>
                          <option value="archived">Archived</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Step 1..N: Select questions for each Part (N = parts.length) */}
              {step >= 1 && step <= parts.length && currentPart && (
                <div className="flex-1 flex flex-col min-h-0">
                  {/* Part Header & Sub-Bar */}
                  <div className="p-4 bg-white border-b flex justify-between items-center shrink-0">
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">
                        {currentPart.name}
                      </h3>
                      <p className="text-xs text-slate-400 capitalize">
                        Skill: {currentPart.skill}
                        {isGroupPart
                          ? ` | ${groupedQuestions.length} passages available → ${currentPart.standardQuestionCount || 0} questions target`
                          : ` | ${currentPart.standardQuestionCount || 0} questions required`}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer h-8 text-xs"
                        onClick={() => setIsNewQuestionOpen(true)}
                      >
                        <Plus className="h-3 w-3 mr-1" />
                        New Question
                      </Button>
                    </div>
                  </div>

                  {/* Filters & Search + Auto-fill bar */}
                  <div className="p-3 bg-slate-50 border-b flex gap-3 items-center shrink-0 flex-wrap">
                    <div className="relative flex-1 min-w-[160px]">
                      <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                      <Input
                        type="search"
                        placeholder={
                          isGroupPart
                            ? "Search passages..."
                            : "Search questions..."
                        }
                        className="pl-8 bg-white h-9 text-xs"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                      />
                    </div>

                    {/* Auto-fill button */}
                    {(() => {
                      const filled = getSelectedCountForPart(currentPart.id);
                      const target = currentPart.standardQuestionCount || 0;
                      const remaining = target - filled;
                      const canFill = isGroupPart
                        ? groupedQuestions.some(
                            (gp) =>
                              !gp.questions.every((q) =>
                                selectedIdsSet.has(q.id),
                              ),
                          )
                        : standaloneQuestions.some(
                            (q) => !selectedIdsSet.has(q.id),
                          );

                      return remaining > 0 && canFill ? (
                        <Button
                          type="button"
                          size="sm"
                          className="bg-emerald-600 hover:bg-emerald-700 text-white h-9 text-xs font-semibold shrink-0 cursor-pointer shadow-sm"
                          onClick={autoFillPart}
                        >
                          <Sparkles className="h-3 w-3 mr-1.5" />
                          Auto-fill{" "}
                          {isGroupPart
                            ? `(need ${Math.ceil(remaining / (groupedQuestions[0]?.questions.length || 3))} more passage${Math.ceil(remaining / (groupedQuestions[0]?.questions.length || 3)) !== 1 ? "s" : ""})`
                            : `${remaining} remaining`}
                        </Button>
                      ) : null;
                    })()}

                    {/* Clear button */}
                    {getSelectedCountForPart(currentPart.id) > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-xs text-rose-500 hover:text-rose-700 hover:bg-rose-50 h-9 shrink-0 cursor-pointer"
                        onClick={clearPart}
                      >
                        Clear all
                      </Button>
                    )}
                  </div>

                  {/* Workspace Split Panels */}
                  <div className="flex-1 min-h-0 grid grid-cols-2">
                    {/* Left panel: Available Question Bank */}
                    <div className="border-r flex flex-col min-h-0">
                      <div className="p-2 border-b bg-white flex justify-between items-center shrink-0">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          {isGroupPart ? "Passage Bank" : "Question Bank"}
                        </span>
                        {isLoadingQuestions && (
                          <span className="animate-pulse text-indigo-600 text-[10px] font-bold">
                            Loading...
                          </span>
                        )}
                        {!isLoadingQuestions && (
                          <span className="text-[10px] text-slate-400">
                            {isGroupPart
                              ? `${groupedQuestions.length} passages`
                              : `${standaloneQuestions.length} questions`}
                          </span>
                        )}
                      </div>

                      <div className="flex-1 overflow-y-auto p-3 space-y-3">
                        {/* Loading skeleton */}
                        {isLoadingQuestions && pickerPage === 1 && (
                          <div className="space-y-3">
                            {[1, 2, 3].map((n) => (
                              <div
                                key={n}
                                className="h-20 bg-slate-100 rounded-lg animate-pulse"
                              />
                            ))}
                          </div>
                        )}

                        {/* ── GROUPED PARTS (P3/P4/P6/P7): Passage-centric cards ── */}
                        {!isLoadingQuestions &&
                          isGroupPart &&
                          groupedQuestions.map((gp) => {
                            const qIds = gp.questions.map((q) => q.id);
                            const allChecked = qIds.every((id) =>
                              selectedIdsSet.has(id),
                            );
                            const someChecked =
                              qIds.some((id) => selectedIdsSet.has(id)) &&
                              !allChecked;
                            const passageLabel = gp.passage.content
                              ? gp.passage.content
                                  .replace(/<[^>]+>/g, "")
                                  .substring(0, 80)
                              : `Passage ${gp.passage.id.substring(0, 8)}…`;

                            return (
                              <div
                                key={gp.passage.id}
                                className={`border rounded-xl bg-white overflow-hidden transition-all cursor-pointer ${
                                  allChecked
                                    ? "border-emerald-300 shadow-emerald-100 shadow-sm"
                                    : someChecked
                                      ? "border-indigo-200 shadow-indigo-50 shadow-sm"
                                      : "border-slate-200 hover:border-slate-300"
                                }`}
                                onClick={() =>
                                  togglePassageQuestions(
                                    gp.passage.id,
                                    gp.questions,
                                  )
                                }
                              >
                                {/* Passage header — click to toggle all questions */}
                                <div className="px-3 py-2.5 flex items-start gap-2.5">
                                  <input
                                    type="checkbox"
                                    checked={allChecked}
                                    ref={(el) => {
                                      if (el) el.indeterminate = someChecked;
                                    }}
                                    onChange={() =>
                                      togglePassageQuestions(
                                        gp.passage.id,
                                        gp.questions,
                                      )
                                    }
                                    onClick={(e) => e.stopPropagation()}
                                    className="w-3.5 h-3.5 text-indigo-600 rounded border-slate-300 cursor-pointer mt-0.5 shrink-0"
                                  />
                                  <div className="flex-1 min-w-0">
                                    {/* Audio indicator */}
                                    {gp.passage.audioUrl && (
                                      <span className="inline-flex items-center gap-1 text-[9px] font-bold bg-blue-50 text-blue-600 border border-blue-100 px-1.5 py-0.5 rounded mb-1">
                                        🎧 Audio
                                      </span>
                                    )}
                                    <p className="text-xs text-slate-700 font-medium leading-snug line-clamp-2">
                                      {passageLabel}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1.5">
                                      <span className="text-[10px] font-bold bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded border border-indigo-100">
                                        {gp.questions.length} questions
                                      </span>
                                      {allChecked && (
                                        <span className="text-[10px] font-bold text-emerald-600">
                                          ✓ Selected
                                        </span>
                                      )}
                                      {someChecked && (
                                        <span className="text-[10px] font-bold text-amber-600">
                                          Partial
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {/* Collapsed sub-questions preview */}
                                <div className="border-t border-slate-100 divide-y divide-slate-50">
                                  {gp.questions.map((q) => {
                                    const choices: any[] = q.choices || [];
                                    const correctChoice = choices.find(
                                      (c: any) => c.isCorrect,
                                    );
                                    const correctLabel =
                                      correctChoice?.label ||
                                      correctChoice?.key ||
                                      null;
                                    return (
                                      <div
                                        key={q.id}
                                        className={`px-4 py-1.5 flex items-center gap-2 text-[11px] transition-colors ${
                                          selectedIdsSet.has(q.id)
                                            ? "text-indigo-700 bg-indigo-50/30"
                                            : "text-slate-400"
                                        }`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          toggleQuestion(q.id);
                                        }}
                                      >
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                            selectedIdsSet.has(q.id)
                                              ? "bg-indigo-500"
                                              : "bg-slate-300"
                                          }`}
                                        />
                                        <span className="line-clamp-1 flex-1">
                                          {q.content?.replace(/<[^>]+>/g, "") ||
                                            "(Audio question)"}
                                        </span>
                                        {correctLabel && (
                                          <span className="text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-100 px-1 py-0.5 rounded shrink-0">
                                            {correctLabel}
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          className="shrink-0 h-5 w-5 flex items-center justify-center rounded text-slate-300 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setPreviewQuestion(q);
                                          }}
                                          title="Quick preview"
                                        >
                                          <Eye className="h-3 w-3" />
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}

                        {/* ── STANDALONE PARTS (P1/P2/P5): individual questions ── */}
                        {!isLoadingQuestions &&
                          !isGroupPart &&
                          standaloneQuestions.map((q) => {
                            const isSelected = selectedIdsSet.has(q.id);
                            // Derive answer key label from choices
                            const choices: any[] = q.choices || [];
                            const correctChoice = choices.find(
                              (c: any) => c.isCorrect,
                            );
                            const correctLabel =
                              correctChoice?.label ||
                              correctChoice?.key ||
                              null;

                            return (
                              <div
                                key={q.id}
                                className={`p-3 border rounded-lg bg-white flex items-start gap-3 transition-all cursor-pointer ${
                                  isSelected
                                    ? "border-emerald-300 bg-emerald-50/20 shadow-emerald-50 shadow-sm"
                                    : "border-slate-200 hover:border-slate-300"
                                }`}
                                onClick={() => toggleQuestion(q.id)}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  readOnly
                                  className="w-3.5 h-3.5 text-indigo-600 rounded border-slate-300 mt-0.5 cursor-pointer shrink-0"
                                />
                                <div className="flex-1 min-w-0">
                                  {/* Badges row */}
                                  <div className="flex flex-wrap gap-1 mb-1">
                                    {q.audioUrl && (
                                      <span className="inline-flex items-center gap-1 text-[9px] font-bold bg-blue-50 text-blue-600 border border-blue-100 px-1.5 py-0.5 rounded">
                                        🎧 Audio
                                      </span>
                                    )}
                                    {correctLabel && (
                                      <span className="inline-flex items-center text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-100 px-1.5 py-0.5 rounded">
                                        Key: {correctLabel}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-slate-700 leading-relaxed font-medium line-clamp-2">
                                    {q.content?.replace(/<[^>]+>/g, "") || (
                                      <span className="italic text-slate-400">
                                        (Audio / no text content)
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex gap-1.5 items-center mt-1.5">
                                    <DifficultyBadge
                                      value={q.difficulty || "medium"}
                                    />
                                    {isSelected && (
                                      <span className="text-[9px] font-bold text-emerald-600">
                                        ✓ Selected
                                      </span>
                                    )}
                                  </div>
                                </div>
                                {/* Preview button — stops propagation so it doesn't toggle checkbox */}
                                <button
                                  type="button"
                                  className="shrink-0 h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPreviewQuestion(q);
                                  }}
                                  title="Quick preview"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            );
                          })}

                        {/* Pagination */}
                        {!isLoadingQuestions && (
                          <AdminPagination
                            compact
                            page={pickerPage}
                            totalPages={totalPages}
                            onPageChange={setPickerPage}
                          />
                        )}

                        {/* Empty State */}
                        {!isLoadingQuestions && pageQuestions.length === 0 && (
                          <div className="text-center py-12 text-slate-400">
                            <HelpCircle className="h-8 w-8 mx-auto text-slate-300 mb-2" />
                            <p className="text-xs">
                              No questions found in this Part.
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right panel: Selected questions / passages for current Part */}
                    <div className="flex flex-col min-h-0 bg-slate-50/30">
                      <div className="p-2 border-b bg-white flex justify-between items-center shrink-0">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          {isGroupPart
                            ? "Selected Passages"
                            : "Selected Questions"}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded border ${
                            getSelectedCountForPart(currentPart.id) ===
                            (currentPart.standardQuestionCount || 0)
                              ? "bg-emerald-50 text-emerald-700 border-emerald-100"
                              : "bg-indigo-50 text-indigo-600 border-indigo-100"
                          }`}
                        >
                          {getSelectedCountForPart(currentPart.id)} /{" "}
                          {currentPart.standardQuestionCount || 0} questions
                        </span>
                      </div>

                      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                        {/* Grouped view for passage-based parts */}
                        {isGroupPart &&
                          selectedGroupedInPart.map((gp, gpIdx) => (
                            <div
                              key={gp.passage.id}
                              className="border border-emerald-200/60 rounded-lg bg-white overflow-hidden shadow-sm"
                            >
                              <div className="px-3 py-2 bg-emerald-50/50 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-100 rounded px-1.5 py-0.5 shrink-0">
                                    P{gpIdx + 1}
                                  </span>
                                  <span className="text-xs text-slate-600 font-medium line-clamp-1">
                                    {gp.passage.content
                                      ?.replace(/<[^>]+>/g, "")
                                      .substring(0, 60) ||
                                      `Passage …${gp.passage.id.substring(0, 6)}`}
                                  </span>
                                </div>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 w-6 p-0 text-slate-300 hover:text-rose-500 hover:bg-rose-50 cursor-pointer shrink-0"
                                  onClick={() =>
                                    togglePassageQuestions(
                                      gp.passage.id,
                                      gp.questions,
                                    )
                                  }
                                  title="Remove passage"
                                >
                                  ×
                                </Button>
                              </div>
                              <div className="divide-y divide-slate-50">
                                {gp.questions.map((q, qi) => (
                                  <div
                                    key={q.id}
                                    className="px-3 py-1.5 flex items-center gap-2 text-[11px] text-slate-500"
                                  >
                                    <span className="text-[10px] font-bold text-slate-400 w-4 shrink-0">
                                      {qi + 1}.
                                    </span>
                                    <span className="line-clamp-1 flex-1">
                                      {q.content?.replace(/<[^>]+>/g, "") ||
                                        "(Audio question)"}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}

                        {/* Flat list for standalone parts */}
                        {!isGroupPart &&
                          selectedStandaloneInPart.map((q, idx) => (
                            <div
                              key={q.id}
                              className="p-3 border border-indigo-100/50 rounded-lg bg-white flex items-center justify-between gap-3 shadow-xs hover:border-indigo-200 transition-all"
                            >
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-0.5">
                                  <span className="text-[10px] font-extrabold text-indigo-600 bg-indigo-50 rounded h-5 w-5 flex items-center justify-center border border-indigo-100 shrink-0">
                                    {idx + 1}
                                  </span>
                                  <span className="text-slate-700 text-xs font-medium line-clamp-1 leading-relaxed">
                                    {q.content?.replace(/<[^>]+>/g, "") || (
                                      <span className="italic text-slate-400">
                                        (Audio question)
                                      </span>
                                    )}
                                  </span>
                                </div>
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                                onClick={() => toggleQuestion(q.id)}
                              >
                                ×
                              </Button>
                            </div>
                          ))}

                        {getSelectedCountForPart(currentPart.id) === 0 && (
                          <div className="text-center py-16 text-slate-400">
                            <div className="text-2xl mb-2">📋</div>
                            <p className="text-xs font-medium">
                              No {isGroupPart ? "passages" : "questions"}{" "}
                              selected yet.
                            </p>
                            <p className="text-[10px] mt-1 text-slate-300">
                              Use Auto-fill or pick manually from the bank.
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Final Review & Save step */}
              {step === reviewStep && (
                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                  {/* Meta summary card */}
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
                    <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
                      <Bookmark className="h-4 w-4 text-indigo-500" />
                      Test Meta Summary
                    </h3>

                    <div className="grid grid-cols-2 gap-4 text-sm pt-2">
                      <div>
                        <span className="text-slate-400 text-xs">
                          Test Title:
                        </span>
                        <p className="font-bold text-slate-800">
                          {formData.title || "—"}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400 text-xs">
                          Duration:
                        </span>
                        <p className="font-bold text-slate-800">
                          {formData.durationMinutes} Minutes
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400 text-xs">Exam:</span>
                        <p className="font-bold text-slate-800">
                          {exams?.find((e) => e.id === formData.examId)?.name ||
                            `Exam ID: ${formData.examId}`}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400 text-xs">
                          Total Selected Questions:
                        </span>
                        <p className="font-bold text-indigo-600">
                          {(formData.questionIds || []).length}
                          {targetTotalQuestions > 0
                            ? ` / ${targetTotalQuestions}`
                            : ""}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Parts Completion Checklist */}
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                    <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
                      <CheckCircle className="h-4 w-4 text-indigo-500" />
                      Parts Completion Matrix
                    </h3>

                    <div className="divide-y divide-slate-100">
                      {parts.map((p) => {
                        const count = getSelectedCountForPart(p.id);
                        const target = p.standardQuestionCount || 0;
                        const isComplete = count === target;

                        return (
                          <div
                            key={p.id}
                            className="py-3 flex items-center justify-between"
                          >
                            <span className="text-xs font-semibold text-slate-700">
                              {p.name}
                            </span>

                            <div className="flex items-center gap-3">
                              <span
                                className={`text-xs font-bold px-2 py-0.5 rounded border ${
                                  isComplete
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-100"
                                    : count > target
                                      ? "bg-rose-50 text-rose-700 border-rose-100"
                                      : "bg-amber-50 text-amber-700 border-amber-100"
                                }`}
                              >
                                {count} / {target}
                              </span>

                              {isComplete ? (
                                <CheckCircle className="h-5 w-5 text-emerald-500" />
                              ) : (
                                <AlertTriangle className="h-5 w-5 text-amber-500" />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Bottom Actions Bar */}
              <div className="p-4 border-t bg-white flex justify-between items-center shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  disabled={step === 0}
                  onClick={() => setStep((s) => s - 1)}
                  className="border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer h-9 text-xs"
                >
                  <ArrowLeft className="h-3.5 w-3.5 mr-1" />
                  Back
                </Button>

                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onOpenChange(false)}
                    className="border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer h-9 text-xs"
                  >
                    Cancel
                  </Button>

                  {step === reviewStep ? (
                    <Button
                      type="button"
                      onClick={handleSaveTest}
                      disabled={isSubmitting}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-md cursor-pointer h-9 text-xs font-bold"
                    >
                      {isSubmitting
                        ? "Saving..."
                        : editingItem
                          ? "Save Changes"
                          : "Create Test"}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={() =>
                        setStep((s) => Math.min(s + 1, reviewStep))
                      }
                      disabled={step === 0 && !formData.examId}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-md cursor-pointer h-9 text-xs disabled:opacity-50"
                    >
                      Next
                      <ArrowRight className="h-3.5 w-3.5 ml-1" />
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </SheetContent>

        {/* Nested Question Creation Form Sheet — only shown when on a part step */}
        {currentPart && (
          <QuestionFormSheet
            open={isNewQuestionOpen}
            onOpenChange={setIsNewQuestionOpen}
            editingItem={null}
            onSubmit={handleCreateNewQuestion}
            parts={parts}
            questionTypes={questionTypes}
            passages={passages}
            variant="dialog"
          />
        )}
      </Sheet>

      {/* ── Quick Preview Dialog ── */}
      <Dialog
        open={!!previewQuestion}
        onOpenChange={(open) => {
          if (!open) setPreviewQuestion(null);
        }}
      >
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[min(520px,calc(100vw-2rem))] flex-col overflow-hidden p-0 gap-0 border-slate-200 sm:max-w-lg">
          {previewQuestion && (
            <>
              <DialogHeader className="px-5 py-4 pr-12 border-b border-slate-100 flex-row items-center justify-between m-0 space-y-0 bg-white shrink-0">
                <div className="flex items-center gap-2">
                  <Eye className="h-4 w-4 text-indigo-500" />
                  <span className="text-sm font-bold text-slate-800">
                    Question Preview
                  </span>
                  {previewQuestion.difficulty && (
                    <DifficultyBadge
                      value={previewQuestion.difficulty || "medium"}
                    />
                  )}
                </div>
              </DialogHeader>

              {/* Scrollable body */}
              <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-4">
                {/* Audio player */}
                {previewQuestion.audioUrl && (
                  <div className="bg-blue-50 rounded-xl border border-blue-100 p-3">
                    <p className="text-[10px] font-bold text-blue-500 uppercase tracking-wider mb-2">
                      🎧 Audio
                    </p>
                    <audio
                      controls
                      className="w-full h-9"
                      src={previewQuestion.audioUrl}
                    >
                      Your browser does not support audio playback.
                    </audio>
                  </div>
                )}

                {/* Question text */}
                {previewQuestion.content && (
                  <div className="bg-slate-50 rounded-xl border border-slate-100 p-4">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                      Question
                    </p>
                    <div
                      className="text-sm text-slate-800 leading-relaxed"
                      dangerouslySetInnerHTML={{
                        __html: previewQuestion.content,
                      }}
                    />
                  </div>
                )}

                {/* Choices */}
                {(previewQuestion.choices || []).length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Answer Choices
                    </p>
                    {(previewQuestion.choices || []).map(
                      (choice: any, idx: number) => {
                        const label =
                          choice.label ||
                          choice.key ||
                          String.fromCharCode(65 + idx);
                        const isCorrect = choice.isCorrect;
                        return (
                          <div
                            key={choice.id || idx}
                            className={`flex items-start gap-3 p-3 rounded-lg border text-sm transition-colors ${
                              isCorrect
                                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                : "bg-white border-slate-100 text-slate-600"
                            }`}
                          >
                            <span
                              className={`shrink-0 h-6 w-6 rounded-full text-xs font-bold flex items-center justify-center border ${
                                isCorrect
                                  ? "bg-emerald-500 border-emerald-500 text-white"
                                  : "bg-slate-100 border-slate-200 text-slate-500"
                              }`}
                            >
                              {label}
                            </span>
                            <span className="flex-1 leading-relaxed">
                              {choice.content || choice.text || "—"}
                            </span>
                            {isCorrect && (
                              <span className="shrink-0 text-[10px] font-bold text-emerald-600 bg-emerald-100 px-1.5 py-0.5 rounded">
                                ✓ Correct
                              </span>
                            )}
                          </div>
                        );
                      },
                    )}
                  </div>
                )}

                {/* Explanation */}
                {previewQuestion.explanation && (
                  <div className="bg-amber-50 rounded-xl border border-amber-100 p-4">
                    <p className="text-[10px] font-bold text-amber-500 uppercase tracking-wider mb-2">
                      💡 Explanation
                    </p>
                    <div
                      className="text-sm text-amber-900 leading-relaxed"
                      dangerouslySetInnerHTML={{
                        __html: previewQuestion.explanation,
                      }}
                    />
                  </div>
                )}

                {/* Fallback if no content at all */}
                {!previewQuestion.audioUrl &&
                  !previewQuestion.content &&
                  (previewQuestion.choices || []).length === 0 && (
                    <div className="text-center py-8 text-slate-400 text-sm italic">
                      No preview data available for this question.
                    </div>
                  )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
