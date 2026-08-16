"use client";

import * as React from "react";
import { useState, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check } from "lucide-react";
import { fetchApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";

export default function NewTestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const unwrappedParams = React.use(params);
  const isEditing = unwrappedParams.id !== "new";
  const testId = unwrappedParams.id;

  const [exams, setExams] = useState<any[]>([]);
  const [parts, setParts] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [examId, setExamId] = useState("");
  const [title, setTitle] = useState("");
  const [type, setType] = useState<"full_test" | "mini_test" | "part_practice">(
    "mini_test",
  );
  const [skill, setSkill] = useState<"listening" | "reading" | "mixed">(
    "mixed",
  );
  const [duration, setDuration] = useState("30");
  const [difficulty, setDifficulty] = useState("medium");
  const [status, setStatus] = useState("draft");
  const [partFilter, setPartFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    setPage(1);
  }, [partFilter]);

  useEffect(() => {
    const promises = [
      fetchApi("/content-svc/taxonomy/exams?limit=50").catch(() => ({
        data: [],
      })),
      fetchApi("/content-svc/taxonomy/parts").catch(() => ({ data: [] })),
      fetchApi("/content-svc/questions?limit=100&reviewStatus=approved").catch(
        () => ({ data: [] }),
      ),
    ];

    if (isEditing) {
      promises.push(fetchApi(`/content-svc/tests/${testId}`).catch(() => null));
    }

    Promise.all(promises).then(
      ([examsRes, partsRes, questionsRes, testRes]) => {
        const examsData = Array.isArray(examsRes)
          ? examsRes
          : examsRes?.data || [];
        const partsData = Array.isArray(partsRes)
          ? partsRes
          : partsRes?.data || [];
        const qData = Array.isArray(questionsRes)
          ? questionsRes
          : questionsRes?.data || [];

        setExams(examsData);
        setParts(partsData);

        if (isEditing && testRes) {
          setExamId(
            String(
              testRes.examId || testRes.exam?.id || (examsData[0]?.id ?? ""),
            ),
          );
          setTitle(testRes.title || "");
          setType(testRes.type || "full_test");
          setSkill(testRes.skill || "mixed");
          setDuration(String(testRes.durationMinutes || 30));
          setDifficulty(testRes.difficulty || "medium");
          setStatus(testRes.status || "draft");

          const qIds = (testRes.questions || []).map((q: any) =>
            String(q.id || q.questionId),
          );
          setSelected(qIds);

          // Inject existing questions into the pool if they aren't in the default fetch
          const existingQs = testRes.questions || [];
          const mergedQs = [...qData];
          existingQs.forEach((eq: any) => {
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
          if (examsData.length > 0) setExamId(String(examsData[0].id));
        }

        setLoading(false);
      },
    );
  }, [isEditing, testId]);

  const rows = useMemo(
    () =>
      questions.filter(
        (q) =>
          partFilter === "all" ||
          q.part?.id === Number(partFilter) ||
          q.partId === Number(partFilter),
      ),
    [questions, partFilter],
  );

  const toggle = (id: string) =>
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  const submit = async () => {
    if (title.trim().length < 4)
      return setError("Tiêu đề đề thi tối thiểu 4 ký tự");
    if (!selected.length) return setError("Chọn ít nhất 1 câu hỏi cho đề");
    if (!examId) return setError("Vui lòng chọn Exam");
    setError("");

    try {
      const metadataData = {
        examId: Number(examId),
        title: title.trim(),
        type,
        skill: type === "full_test" ? "mixed" : skill,
        durationMinutes: Number(duration) || 30,
        difficulty,
      };

      if (isEditing) {
        // 1. Update metadata
        await fetchApi(`/content-svc/tests/${testId}`, {
          method: "PATCH",
          body: JSON.stringify(metadataData),
        });

        // 2. Sync status if changed
        try {
          await fetchApi(`/content-svc/tests/${testId}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status }),
          });
        } catch (statusErr: any) {
          console.warn("Status sync issue:", statusErr);
        }

        // 3. Sync questions
        const detail = await fetchApi(`/content-svc/tests/${testId}`);
        const previousIds: string[] = (detail.questions || []).map((q: any) =>
          String(q.id || q.questionId),
        );
        const nextIds: string[] = selected;

        // a) DELETE removed
        const toRemove = previousIds.filter(
          (id: string) => !nextIds.includes(id),
        );
        for (const qid of toRemove) {
          await fetchApi(`/content-svc/tests/${testId}/questions/${qid}`, {
            method: "DELETE",
          });
        }

        // b) POST added
        const toAdd = nextIds.filter((id: string) => !previousIds.includes(id));
        if (toAdd.length > 0) {
          await fetchApi(`/content-svc/tests/${testId}/questions`, {
            method: "POST",
            body: JSON.stringify({ questionIds: toAdd }),
          });
        }

        // c) PATCH reorder
        if (nextIds.length > 0) {
          await fetchApi(`/content-svc/tests/${testId}/questions/reorder`, {
            method: "PATCH",
            body: JSON.stringify({
              orders: nextIds.map((id: string, idx: number) => ({
                questionId: id,
                orderNo: idx + 1,
              })),
            }),
          });
        }
      } else {
        // Create Mode
        const created = await fetchApi("/content-svc/tests", {
          method: "POST",
          body: JSON.stringify(metadataData),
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
                  orders: selected.map((id: string, idx: number) => ({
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
      alert(`Có lỗi xảy ra: ${e.message}`);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500">Đang tải dữ liệu...</div>
    );
  }

  return (
    <div className="space-y-6 max-w-300 mx-auto pb-10">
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

      <div className="grid gap-6 lg:grid-cols-[340px_1fr] items-start">
        {/* Left Panel */}
        <div className="bg-white rounded-lg border border-slate-200 shadow-sm sticky top-6">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="font-semibold text-slate-800 text-[15px]">
              Thông tin đề
            </h2>
          </div>
          <div className="p-5 space-y-6">
            <div className="space-y-4">
              <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                Cơ bản
              </h4>

              <div className="space-y-1.5">
                <Label className="text-[11px] uppercase font-bold text-slate-500">
                  Exam <span className="text-rose-500">*</span>
                </Label>
                <Select
                  value={examId}
                  onValueChange={(v) => setExamId(v || "")}
                >
                  <SelectTrigger className="bg-white h-9 text-[13px] border-slate-200">
                    <SelectValue placeholder="Chọn kỳ thi">
                      {examId
                        ? exams.find((e) => String(e.id) === examId)?.name ||
                          exams.find((e) => String(e.id) === examId)?.title ||
                          examId
                        : "Chọn kỳ thi"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {exams.map((e) => (
                      <SelectItem
                        key={e.id}
                        value={String(e.id)}
                        label={e.name || e.title}
                        className="text-[13px]"
                      >
                        {e.name || e.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[11px] uppercase font-bold text-slate-500">
                  Tiêu đề <span className="text-rose-500">*</span>
                </Label>
                <Input
                  value={title}
                  onChange={(e: any) => setTitle(e.target.value)}
                  placeholder="Mini Test - Listening 25"
                  className={`bg-white h-9 text-[13px] border-slate-200 ${error && !title.trim() ? "border-rose-500 focus-visible:ring-rose-500" : ""}`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-[11px] uppercase font-bold text-slate-500">
                    Loại đề
                  </Label>
                  <Select
                    value={type}
                    onValueChange={(v: any) => {
                      setType(v);
                      if (v === "full_test") setSkill("mixed");
                    }}
                  >
                    <SelectTrigger className="bg-white h-9 text-[13px] border-slate-200">
                      <SelectValue placeholder="Chọn loại đề">
                        {type === "full_test"
                          ? "Full test"
                          : type === "mini_test"
                            ? "Mini test"
                            : type === "part_practice"
                              ? "Drill (Part)"
                              : type}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem
                        value="full_test"
                        label="Full test"
                        className="text-[13px]"
                      >
                        Full test
                      </SelectItem>
                      <SelectItem
                        value="mini_test"
                        label="Mini test"
                        className="text-[13px]"
                      >
                        Mini test
                      </SelectItem>
                      <SelectItem
                        value="part_practice"
                        label="Drill (Part)"
                        className="text-[13px]"
                      >
                        Drill (Part)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[11px] uppercase font-bold text-slate-500">
                    Kỹ năng
                  </Label>
                  <Select
                    disabled={type === "full_test"}
                    value={type === "full_test" ? "mixed" : skill}
                    onValueChange={(v: any) => setSkill(v)}
                  >
                    <SelectTrigger
                      className={`h-9 text-[13px] border-slate-200 ${type === "full_test" ? "bg-slate-50 text-slate-400" : "bg-white"}`}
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
                      <SelectItem
                        value="listening"
                        label="Listening"
                        className="text-[13px]"
                      >
                        Listening
                      </SelectItem>
                      <SelectItem
                        value="reading"
                        label="Reading"
                        className="text-[13px]"
                      >
                        Reading
                      </SelectItem>
                      <SelectItem
                        value="mixed"
                        label="Mixed"
                        className="text-[13px]"
                      >
                        Mixed
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-[11px] uppercase font-bold text-slate-500">
                    Thời lượng (phút)
                  </Label>
                  <Input
                    type="number"
                    min={5}
                    value={duration}
                    onChange={(e: any) => setDuration(e.target.value)}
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
                    onValueChange={(v) => setDifficulty(v || "medium")}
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
                      <SelectItem
                        value="easy"
                        label="Dễ"
                        className="text-[13px]"
                      >
                        Dễ
                      </SelectItem>
                      <SelectItem
                        value="medium"
                        label="Trung bình"
                        className="text-[13px]"
                      >
                        Trung bình
                      </SelectItem>
                      <SelectItem
                        value="hard"
                        label="Khó"
                        className="text-[13px]"
                      >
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
                    value={status}
                    onValueChange={(v) => setStatus(v || "")}
                  >
                    <SelectTrigger className="bg-white h-9 text-[13px] border-slate-200">
                      <SelectValue placeholder="Chọn trạng thái">
                        {status === "draft"
                          ? "Nháp"
                          : status === "published"
                            ? "Xuất bản"
                            : status}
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
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wider text-indigo-500 font-bold mb-1">
                Đã chọn
              </p>
              <p className="tnum text-[28px] font-bold leading-none text-indigo-700">
                {selected.length}
                <span className="ml-1.5 text-[13px] font-medium text-indigo-500 tracking-normal">
                  câu hỏi
                </span>
              </p>
            </div>

            {error && (
              <p className="text-[12px] text-rose-500 font-medium">{error}</p>
            )}

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
              <Button
                variant="outline"
                onClick={() => setSelected([])}
                className="text-slate-600 border-slate-200 h-9 text-[13px]"
              >
                Bỏ chọn hết
              </Button>
              <Button
                onClick={submit}
                className="bg-slate-900 hover:bg-slate-800 text-white shadow-sm h-9 text-[13px] px-6"
              >
                Lưu đề
              </Button>
            </div>
          </div>
        </div>

        {/* Right Panel */}
        <div className="bg-white rounded-lg border border-slate-200 shadow-sm flex flex-col h-full overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5 flex items-center justify-between bg-slate-50/50">
            <h2 className="font-semibold text-slate-800 text-[15px]">
              Ngân hàng câu hỏi (đã duyệt)
            </h2>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-[12px] font-medium text-slate-500">
                  Lọc Part:
                </span>
                <Select
                  value={partFilter}
                  onValueChange={(v) => setPartFilter(v || "all")}
                >
                  <SelectTrigger className="w-55 bg-white h-8 text-[12px] border-slate-200">
                    <SelectValue placeholder="Lọc Part">
                      {partFilter === "all"
                        ? "Tất cả"
                        : `Part ${parts.find((p) => String(p.id) === partFilter)?.name || parts.find((p) => String(p.id) === partFilter)?.partNo || partFilter}`}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-[12px]">
                      Tất cả
                    </SelectItem>
                    {parts.map((p) => (
                      <SelectItem
                        key={p.id}
                        value={String(p.id)}
                        label={`Part ${p.name || p.partNo || p.id}`}
                        className="text-[12px]"
                      >
                        Part {p.name || p.partNo || p.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <span className="text-[12px] text-slate-500 bg-white border border-slate-200 px-2.5 py-1 rounded-md font-mono">
                {rows.length} câu
              </span>
            </div>
          </div>

          <div className="flex-1 overflow-x-auto bg-white">
            <Table className="w-full text-sm">
              <TableHeader>
                <TableRow className="hover:bg-transparent border-b-slate-100">
                  <TableHead className="w-12 text-center"></TableHead>
                  <TableHead className="w-24 font-medium text-slate-400 text-[12px] py-3">
                    ID
                  </TableHead>
                  <TableHead className="font-medium text-slate-400 text-[12px] py-3">
                    NỘI DUNG
                  </TableHead>
                  <TableHead className="w-32 font-medium text-slate-400 text-[12px] py-3">
                    PART
                  </TableHead>
                  <TableHead className="w-24 font-medium text-slate-400 text-[12px] py-3 text-center">
                    ĐỘ KHÓ
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.slice((page - 1) * 15, page * 15).map((q) => {
                  const isSelected = selected.includes(q.id);
                  const displayId =
                    q.id.split("-").pop()?.substring(0, 7) || q.id;
                  const previewText =
                    (q.content || "")
                      .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
                      .replace(/<[^>]+>/g, "")
                      .trim() || "Audio / Image";

                  return (
                    <TableRow
                      key={q.id}
                      onClick={() => toggle(q.id)}
                      className={`cursor-pointer transition-colors border-b-slate-100/60 ${isSelected ? "bg-indigo-50/50 hover:bg-indigo-50" : "hover:bg-slate-50 group"}`}
                    >
                      <TableCell className="text-center align-top py-3">
                        <Checkbox
                          checked={isSelected}
                          className={`mt-1 transition-colors ${isSelected ? "border-indigo-600 bg-indigo-600" : "border-slate-300 group-hover:border-slate-400"}`}
                        />
                      </TableCell>
                      <TableCell className="align-top py-3">
                        <span className="font-mono text-[13px] text-slate-400">
                          {displayId}
                        </span>
                      </TableCell>
                      <TableCell className="align-top py-3 text-[13px] text-slate-700 font-medium max-w-50 md:max-w-75 lg:max-w-100 truncate whitespace-normal">
                        <div
                          className="line-clamp-2 leading-relaxed"
                          title={previewText}
                        >
                          {previewText}
                        </div>
                      </TableCell>
                      <TableCell className="align-top py-3 text-[13px] text-slate-500">
                        {q.part
                          ? q.part.name
                          : q.partId
                            ? `Part ${q.partId}`
                            : "-"}
                      </TableCell>
                      <TableCell className="align-top py-3 text-[13px] text-slate-500 text-center">
                        {q.difficulty === "easy"
                          ? "Dễ"
                          : q.difficulty === "hard"
                            ? "Khó"
                            : "Vừa"}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {rows.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="text-center py-12 text-slate-400"
                    >
                      Không tìm thấy câu hỏi nào
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            {rows.length > 15 && (
              <div className="p-4 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[12px] text-slate-500 font-medium">
                  Hiển thị {(page - 1) * 15 + 1} -{" "}
                  {Math.min(page * 15, rows.length)} / {rows.length} câu
                </span>
                <div className="flex gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="h-7 px-3 text-[12px] bg-white"
                  >
                    Trước
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPage((p) =>
                        Math.min(Math.ceil(rows.length / 15), p + 1),
                      )
                    }
                    disabled={page === Math.ceil(rows.length / 15)}
                    className="h-7 px-3 text-[12px] bg-white"
                  >
                    Sau
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
