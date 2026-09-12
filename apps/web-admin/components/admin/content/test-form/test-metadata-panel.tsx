"use client";

import { useState, useMemo } from "react";
import { Bot, ChevronDown, ChevronUp, X, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const DEFAULT_DURATIONS: Record<string, number> = {
  full_test: 120,
  mini_test: 45,
  part_practice: 15,
};

export type TestType = "full_test" | "mini_test" | "part_practice";

export interface TestMetadata {
  examId: string;
  title: string;
  type: TestType;
  duration: string;
  difficulty: string;
  status: string;
  isAiGenerated: boolean;
  skill: string;
}

interface TestMetadataPanelProps {
  exams: any[];
  parts: any[];
  isEditing: boolean;
  metadata: TestMetadata;
  onMetadataChange: (patch: Partial<TestMetadata>) => void;
  selectedCount: number;
  selectedQuestions: any[];
  onClearAll: () => void;
  onToggleQuestions: (ids: string[]) => void;
  onSubmit: () => void;
  saving: boolean;
  error: string;
}

function stripHtml(text: string) {
  if (!text) return '';
  const noMarkdown = text.replace(/!\[[^\]]*\]\([^)]+\)/g, "");
  if (typeof document === 'undefined') return noMarkdown.replace(/<[^>]+>/g, '').trim();
  const tmp = document.createElement('div');
  tmp.innerHTML = noMarkdown;
  return (tmp.textContent || tmp.innerText || '').trim();
}

export function TestMetadataPanel({
  exams,
  parts,
  isEditing,
  metadata,
  onMetadataChange,
  selectedCount,
  selectedQuestions,
  onClearAll,
  onToggleQuestions,
  onSubmit,
  saving,
  error,
}: TestMetadataPanelProps) {
  const [showSelected, setShowSelected] = useState(false);
  const [collapsedParts, setCollapsedParts] = useState<Record<number, boolean>>({});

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

  const handleTypeChange = (newType: TestType) => {
    const patch: Partial<TestMetadata> = { type: newType };
    const currentDefault = Object.values(DEFAULT_DURATIONS).includes(
      Number(duration),
    );
    if (currentDefault) patch.duration = String(DEFAULT_DURATIONS[newType]);
    if (newType === "full_test") patch.skill = "mixed";
    onMetadataChange(patch);
  };

  const typeLabel =
    type === "full_test"
      ? "Full Test"
      : type === "mini_test"
        ? "Mini Test"
        : "Part Practice";
  const statusLabel =
    status === "draft"
      ? "Nháp"
      : status === "published"
        ? "Xuất bản"
        : "Lưu trữ";

  // Group selected questions by Part for better visualization
  const selectedByPart = useMemo(() => {
    const map = new Map<number, any[]>();
    for (const q of selectedQuestions) {
      const pId = q.part?.id || q.partId;
      if (!pId) continue;
      if (!map.has(pId)) map.set(pId, []);
      map.get(pId)!.push(q);
    }
    return map;
  }, [selectedQuestions]);

  // Compute structure progress
  const structureProgress = useMemo(() => {
    if (!parts || parts.length === 0) return [];

    // For TOEIC Full Test, we want all 7 parts.
    // If it's a specific exam, we just take the parts of that exam.
    // Since we don't strictly filter parts by examId right now in frontend,
    // let's just show progress for parts that are relevant to the selected exam.
    const examParts = parts.filter(
      (p) =>
        !examId || String(p.exam?.id) === examId || String(p.examId) === examId,
    );

    // Sort parts properly (assuming their names have numbers like "Part 1")
    examParts.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );

    return examParts.map((p) => {
      const selectedForPart = selectedByPart.get(p.id)?.length || 0;
      const target = p.standardQuestionCount || 0;

      let status: "ok" | "missing" | "over" = "ok";
      if (type === "full_test") {
        if (selectedForPart < target) status = "missing";
        if (selectedForPart > target) status = "over";
      } else {
        // For mini_test / part_practice, it's just informational
        if (selectedForPart > target && target > 0) status = "over";
        else status = "ok";
      }

      return {
        part: p,
        selected: selectedForPart,
        target,
        status,
      };
    });
  }, [parts, selectedByPart, examId, type]);

  // Check if we can submit (Full Test requires exact structure)
  const isStructureValid = useMemo(() => {
    if (type !== "full_test") return true;
    return structureProgress.every((sp) => sp.status === "ok");
  }, [structureProgress, type]);

  const handleSmartSubmit = () => {
    if (type === "full_test" && !isStructureValid) {
      // It will be caught by validation or we can show an alert
      // But we let the main submit handle or we can block here
    }
    onSubmit();
  };

  return (
    <div className="space-y-4">
      {/* Metadata card */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-sm sticky top-6">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-800 text-[15px]">
            Thông tin đề
          </h2>
        </div>
        <div className="p-5 space-y-5">
          {/* Exam */}
          <div className="space-y-1.5">
            <Label className="text-[11px] uppercase font-bold text-slate-500">
              Exam <span className="text-rose-500">*</span>
            </Label>
            <Select
              value={examId}
              onValueChange={(v) => onMetadataChange({ examId: v || "" })}
            >
              <SelectTrigger className="bg-white h-9 text-[13px] border-slate-200">
                <SelectValue placeholder="Chọn kỳ thi">
                  {examId
                    ? exams.find((e) => String(e.id) === examId)?.name || examId
                    : "Chọn kỳ thi"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {exams.map((e) => (
                  <SelectItem
                    key={e.id}
                    value={String(e.id)}
                    className="text-[13px]"
                  >
                    {e.name || e.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Title */}
          <div className="space-y-1.5">
            <Label className="text-[11px] uppercase font-bold text-slate-500">
              Tiêu đề <span className="text-rose-500">*</span>
            </Label>
            <Input
              value={title}
              onChange={(e) => onMetadataChange({ title: e.target.value })}
              placeholder="VD: Mini Test Listening – Part 3 & 4"
              className={`bg-white h-9 text-[13px] border-slate-200 ${
                error && !title.trim()
                  ? "border-rose-500 focus-visible:ring-rose-500"
                  : ""
              }`}
            />
          </div>

          {/* Type + Skill + Duration */}
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[11px] uppercase font-bold text-slate-500">
                Loại đề
              </Label>
              <Select
                value={type}
                onValueChange={(v: any) => handleTypeChange(v)}
              >
                <SelectTrigger className="bg-white h-9 text-[13px] border-slate-200">
                  <SelectValue placeholder="Chọn loại">{typeLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="full_test" className="text-[13px]">
                    Full Test
                    <span className="ml-2 text-slate-400 text-[11px]">
                      120 phút
                    </span>
                  </SelectItem>
                  <SelectItem value="mini_test" className="text-[13px]">
                    Mini Test
                    <span className="ml-2 text-slate-400 text-[11px]">
                      45 phút
                    </span>
                  </SelectItem>
                  <SelectItem value="part_practice" className="text-[13px]">
                    Part Practice
                    <span className="ml-2 text-slate-400 text-[11px]">
                      15 phút
                    </span>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] uppercase font-bold text-slate-500">
                Kỹ năng
              </Label>
              <Select
                value={skill}
                onValueChange={(v) => onMetadataChange({ skill: v || "mixed" })}
              >
                <SelectTrigger
                  className={`h-9 text-[13px] border-slate-200 ${type === "full_test" ? "bg-slate-50 text-slate-400" : "bg-white"}`}
                  disabled={type === "full_test"}
                >
                  <SelectValue placeholder="Chọn kỹ năng">
                    {skill === "listening"
                      ? "Listening"
                      : skill === "reading"
                        ? "Reading"
                        : "Mixed"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="listening" className="text-[13px]">
                    Listening
                  </SelectItem>
                  <SelectItem value="reading" className="text-[13px]">
                    Reading
                  </SelectItem>
                  <SelectItem value="mixed" className="text-[13px]">
                    Mixed
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] uppercase font-bold text-slate-500">
                Thời lượng (phút)
              </Label>
              <Input
                type="number"
                min={5}
                value={duration}
                onChange={(e) => onMetadataChange({ duration: e.target.value })}
                className="bg-white h-9 text-[13px] border-slate-200"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[11px] uppercase font-bold text-slate-500">
                Độ khó
              </Label>
              <Select
                value={difficulty}
                onValueChange={(v) =>
                  onMetadataChange({ difficulty: v || "medium" })
                }
              >
                <SelectTrigger className="bg-white h-9 text-[13px] border-slate-200">
                  <SelectValue placeholder="Chọn độ khó">
                    {difficulty === "easy"
                      ? "Dễ"
                      : difficulty === "hard"
                        ? "Khó"
                        : "Trung bình"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="easy" label="Dễ" className="text-[13px]">
                    Dễ
                  </SelectItem>
                  <SelectItem
                    value="medium"
                    label="Trung bình"
                    className="text-[13px]"
                  >
                    Trung bình
                  </SelectItem>
                  <SelectItem value="hard" label="Khó" className="text-[13px]">
                    Khó
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] uppercase font-bold text-slate-500">
                Trạng thái
              </Label>
              <Select
                value={status ?? undefined}
                onValueChange={(val) =>
                  onMetadataChange({ status: val ?? undefined })
                }
                disabled={saving}
              >
                <SelectTrigger className="bg-white h-9 text-[13px] border-slate-200">
                  <SelectValue placeholder="Chọn trạng thái">
                    {statusLabel}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    value="draft"
                    label="Nháp"
                    className="text-[13px]"
                  >
                    Nháp
                  </SelectItem>
                  <SelectItem
                    value="published"
                    label="Xuất bản"
                    className="text-[13px]"
                  >
                    Xuất bản
                  </SelectItem>
                  <SelectItem
                    value="archived"
                    label="Lưu trữ"
                    className="text-[13px]"
                  >
                    Lưu trữ
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* AI Generated */}
          <div className="flex items-center gap-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5">
            <Bot className="w-4 h-4 text-slate-400 shrink-0" />
            <div className="flex-1">
              <p className="text-[13px] font-medium text-slate-700">
                Tạo bởi AI
              </p>
              <p className="text-[11px] text-slate-400">
                Đánh dấu đề do AI sinh ra
              </p>
            </div>
            <Checkbox
              checked={isAiGenerated}
              onCheckedChange={(v) => onMetadataChange({ isAiGenerated: !!v })}
              className="border-slate-300"
            />
          </div>

          {/* Structure Tracker (Blueprint) */}
          <div className="pt-2 border-t border-slate-100">
            <Label className="text-[11px] uppercase font-bold text-slate-500 mb-3 block">
              Cấu trúc đề ({typeLabel})
            </Label>

            {structureProgress.length > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                {structureProgress.map((sp) => (
                  <div key={sp.part.id} className="flex flex-col gap-1">
                    <div className="flex justify-between text-[11px] font-medium text-slate-500">
                      <span>{sp.part.name}</span>
                      <span
                        className={
                          sp.status === "ok" && sp.selected > 0
                            ? "text-emerald-600 font-bold"
                            : sp.status === "missing" && type === "full_test"
                              ? "text-rose-500"
                              : sp.status === "over"
                                ? "text-amber-500"
                                : "text-slate-400"
                        }
                      >
                        {sp.selected} / {sp.target || "?"}
                      </span>
                    </div>
                    {sp.target > 0 && (
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            sp.status === "ok"
                              ? "bg-emerald-500"
                              : sp.status === "missing" && type === "full_test"
                                ? "bg-rose-400"
                                : sp.status === "over"
                                  ? "bg-amber-400"
                                  : "bg-indigo-400"
                          }`}
                          style={{
                            width: `${Math.min(100, (sp.selected / sp.target) * 100)}%`,
                          }}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[12px] text-slate-400 italic">
                Vui lòng chọn Exam để xem cấu trúc.
              </p>
            )}

            {type === "full_test" && !isStructureValid && (
              <div className="mt-3 flex items-start gap-2 bg-rose-50 text-rose-700 p-2.5 rounded-md border border-rose-100">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="text-[11px] leading-relaxed">
                  Full Test yêu cầu phải chọn khớp 100% số lượng câu hỏi theo
                  cấu trúc chuẩn của từng Part.
                </p>
              </div>
            )}
          </div>

          {/* Selected count summary */}
          <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 px-4 py-3 flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-indigo-500 font-bold mb-1">
                Đã chọn
              </p>
              <p className="tnum text-[28px] font-bold leading-none text-indigo-700">
                {selectedCount}
              </p>
            </div>
            {/* Auto Generate Button Placeholder - To be implemented in Phase 3 */}
            <Button
              variant="secondary"
              className="bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 h-8 text-[12px] px-3 font-semibold shadow-sm"
              disabled
            >
              ✨ Sinh tự động
            </Button>
          </div>

          {error && (
            <p className="text-[12px] text-rose-500 font-medium">{error}</p>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              variant="outline"
              onClick={onClearAll}
              disabled={selectedCount === 0}
              className="text-slate-600 border-slate-200 h-9 text-[13px]"
            >
              Bỏ chọn
            </Button>
            <Button
              onClick={handleSmartSubmit}
              disabled={saving || (type === "full_test" && !isStructureValid)}
              className="bg-slate-900 hover:bg-slate-800 text-white shadow-sm h-9 text-[13px] px-6"
            >
              {saving ? "Đang lưu..." : "Lưu đề"}
            </Button>
          </div>
        </div>
      </div>

      {/* Selected questions collapsible */}
      {selectedCount > 0 && (
        <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden">
          <button
            onClick={() => setShowSelected((v) => !v)}
            className="w-full flex items-center justify-between px-5 py-3.5 text-left hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-semibold text-slate-800">
                Danh sách đã chọn
              </span>
              <span className="text-[11px] bg-indigo-100 text-indigo-700 font-bold px-2 py-0.5 rounded-full">
                {selectedCount}
              </span>
            </div>
            {showSelected ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showSelected && (
            <div className="border-t border-slate-100 max-h-150 overflow-y-auto">
              {Array.from(selectedByPart.entries())
                .sort((a, b) => {
                  const pA = parts.find((p) => p.id === a[0]);
                  const pB = parts.find((p) => p.id === b[0]);
                  return (pA?.name || "").localeCompare(
                    pB?.name || "",
                    undefined,
                    { numeric: true },
                  );
                })
                .map(([pId, qs]) => {
                  const partInfo = parts.find((p) => p.id === pId);
                  return (
                    <div
                      key={pId}
                      className="border-b border-slate-100 last:border-0"
                    >
                      <button
                        type="button"
                        onClick={() => setCollapsedParts(prev => ({ ...prev, [pId]: !prev[pId] }))}
                        className="w-full bg-slate-50/80 hover:bg-slate-100/60 px-4 py-2 border-b border-slate-100 flex items-center justify-between sticky top-0 transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          {collapsedParts[pId] ? (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                          ) : (
                            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                          )}
                          <span className="text-[12px] font-bold text-slate-700">
                            {partInfo?.name || `Part ${pId}`}
                          </span>
                        </div>
                        <span 
                          className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                            metadata.type === 'full_test' && partInfo?.standardQuestionCount && qs.length !== partInfo.standardQuestionCount
                              ? 'text-rose-600 bg-rose-50 border-rose-200 font-bold'
                              : 'text-slate-500 bg-white border-slate-200'
                          }`}
                        >
                          {qs.length} {metadata.type === 'full_test' && partInfo?.standardQuestionCount ? `/ ${partInfo.standardQuestionCount}` : ''} câu
                        </span>
                      </button>
                      
                      {!collapsedParts[pId] && (
                        <div className="divide-y divide-slate-50">
                          {(() => {
                            const passagesMap = new Map<string, { passage: any; questions: any[] }>();
                            qs.forEach(q => {
                              const passageId = q.passage?.id || `no-passage-${q.id}`;
                              if (!passagesMap.has(passageId)) {
                                passagesMap.set(passageId, { passage: q.passage, questions: [] });
                              }
                              passagesMap.get(passageId)!.questions.push(q);
                            });

                            return Array.from(passagesMap.values()).map(({ passage, questions }, pIdx) => (
                              <div key={passage?.id || `no-passage-${pIdx}`} className="p-3 bg-white border-b border-slate-100 last:border-0">
                                {passage && (
                                  <div className="mb-3 p-3 bg-slate-50 rounded-lg border border-slate-100 text-sm">
                                    <div className="font-semibold text-slate-700 mb-2 flex justify-between items-center">
                                      <span>Passage</span>
                                      {passage.audioUrl && (
                                        <audio controls src={passage.audioUrl} className="h-8 w-48" />
                                      )}
                                    </div>
                                    {passage.introText && (
                                      <div className="text-indigo-600 font-medium italic text-[12px] mb-2 px-2 border-l-2 border-indigo-400">
                                        {passage.introText}
                                      </div>
                                    )}
                                    {passage.imageUrl && (
                                      <img src={passage.imageUrl} alt="Passage" className="max-h-40 rounded mb-2 border border-slate-200" />
                                    )}
                                    {passage.content && (
                                      <div className="text-slate-600 whitespace-pre-wrap text-[12px] line-clamp-3 hover:line-clamp-none cursor-pointer" title="Click to view full">
                                        {passage.content}
                                      </div>
                                    )}
                                  </div>
                                )}
                                <div className="space-y-1">
                                  {questions.map((q, idx) => {
                                    const preview =
                                      stripHtml(q.content || q.stem || "") ||
                                      "Audio / Image";
                                    return (
                                      <div
                                        key={q.id}
                                        className="flex items-start gap-3 px-2 py-1.5 hover:bg-slate-50 group transition-colors rounded"
                                      >
                                        <span className="text-[11px] font-mono text-slate-300 pt-0.5 w-5 shrink-0 text-right">
                                          {idx + 1}
                                        </span>
                                        <p className="text-[12px] text-slate-600 line-clamp-2 flex-1 leading-relaxed">
                                          {preview}
                                        </p>
                                        <button
                                          onClick={() => onToggleQuestions([q.id])}
                                          className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity p-0.5 hover:text-rose-500 text-slate-300 bg-white border border-slate-200 rounded shadow-sm"
                                          title="Bỏ chọn"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ));
                          })()}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
