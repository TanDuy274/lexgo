"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Undo2,
  XCircle,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RowsSkeleton } from "@/components/lexgo/empty-state";
import { ReviewBadge } from "@/components/admin/status";
import { ItemPreview } from "@/components/admin/bank/item-preview";
import { ApiError, fetchApi } from "@/lib/api";
import { useCurrentUser } from "@/lib/current-user";
import { can } from "@/lib/permissions";
import {
  DIFFICULTY_LABELS,
  GROUP_PARTS,
  PART_NAMES,
  SOURCE_LABELS,
  type Part,
  type PartCode,
  type ReviewStatus,
} from "@/lib/content";
import { cn } from "@/lib/utils";
import { Field, MarkedTextarea, MediaField } from "./fields";
import { QuestionCard, type Taxonomy } from "./question-card";
import {
  GROUP_SIZE_RANGE,
  draftFromGroup,
  draftFromSingle,
  emptyDraft,
  emptyQuestion,
  groupPayload,
  singlePayload,
  type Draft,
} from "./editor-types";
import { sendLabelFeedback, textToSpeech } from "./ai-assist";
import { completionPlan } from "./ai-complete";

type PassageType = {
  id: number;
  code: string;
  name: string;
  labelEn?: string | null;
  applicableParts?: number[] | null;
};
type Check = { structure: string[]; approval: string[] };

/**
 * Trình soạn thống nhất (docs chốt đợt A): chọn Part → form đổi theo chuẩn đề.
 * Câu lẻ (Part 1, 2, 5) hoặc nhóm câu (Part 3, 4, 6, 7) với đoạn văn / bài nghe + câu con.
 */
export function ItemEditor({
  mode,
  id,
  part: initialPart,
}: {
  mode: "new" | "single" | "group";
  /** id câu (single) hoặc id nhóm (group) */
  id?: string;
  part?: PartCode;
}) {
  const router = useRouter();
  const user = useCurrentUser();
  // Duyệt / từ chối theo quyền question.review
  const isAdmin = can(user, "question.review");
  const [parts, setParts] = useState<Part[]>([]);
  const [types, setTypes] = useState<PassageType[]>([]);
  const [taxonomy, setTaxonomy] = useState<Taxonomy>({
    grammar: [],
    vocab: [],
    formats: [],
  });
  const [draft, setDraft] = useState<Draft | null>(
    mode === "new" && initialPart
      ? emptyDraft(initialPart, GROUP_PARTS.includes(initialPart))
      : null,
  );
  const [dirty, setDirty] = useState(false);
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [rejecting, setRejecting] = useState<string | null>(null);
  // Thu gọn: soạn mới mở hết; mở nhóm có sẵn thì chỉ mở phần đoạn văn, câu hỏi thu gọn
  const [passageOpen, setPassageOpen] = useState(true);
  const [collapsed, setCollapsed] = useState<boolean[]>([]);
  const [ttsBusy, setTtsBusy] = useState(false);
  // "AI làm phần còn thiếu": bước đang chạy
  const [aiStep, setAiStep] = useState<string | null>(null);
  // Câu AI thuộc kho đề: người duyệt đánh dấu đã kiểm tra độ khó trước khi duyệt
  const [difficultyChecked, setDifficultyChecked] = useState(false);

  useEffect(() => {
    Promise.all([
      fetchApi("/content-svc/taxonomy/parts"),
      fetchApi("/content-svc/taxonomy/passage-types"),
      fetchApi("/content-svc/taxonomy/grammar-topics"),
      fetchApi("/content-svc/taxonomy/vocab-topics"),
      fetchApi("/content-svc/taxonomy/question-formats"),
    ])
      .then(([p, t, g, v, f]) => {
        setParts(p);
        setTypes(t);
        setTaxonomy({ grammar: g, vocab: v, formats: f });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (mode === "single" && id)
      fetchApi(`/content-svc/questions/${id}`)
        .then((q) => {
          // Câu thuộc nhóm thì mở trình soạn nhóm
          if (q.passage?.id)
            router.replace(
              `/dashboard/content/questions/group/${q.passage.id}`,
            );
          else setDraft(draftFromSingle(q));
        })
        .catch(() => {});
    if (mode === "group" && id)
      fetchApi(`/content-svc/questions/groups/${id}`)
        .then((g) => {
          const d = draftFromGroup(g);
          setDraft(d);
          setCollapsed(d.questions.map(() => true));
        })
        .catch(() => {});
  }, [mode, id, router]);

  const part = draft?.part;
  const partId = parts.find((p) => p.code === part)?.id;
  const isGroup = !!part && GROUP_PARTS.includes(part);
  // Part 3 chỉ có một loại bài nghe (hội thoại): tự gán khi lưu, không bắt chọn
  const conversationId =
    types.find((t) => t.code === "conversation")?.id ?? null;
  const withDefaults = (d: Draft): Draft =>
    d.part === "P3" && d.typeId == null && conversationId
      ? { ...d, typeId: conversationId }
      : d;

  // Kiểm tra trực tiếp (cùng quy tắc với backend), chờ 600ms sau lần gõ cuối
  const checkBody =
    draft && partId
      ? JSON.stringify(checkPayload(withDefaults(draft), partId))
      : null;
  useEffect(() => {
    if (!checkBody) return;
    const t = setTimeout(() => {
      fetchApi("/content-svc/questions/check", {
        method: "POST",
        body: checkBody,
        silent: true,
      })
        .then(setCheck)
        .catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [checkBody]);

  if (!part) return <PartPicker />;
  if (!draft || !partId) return <RowsSkeleton rows={10} />;

  const update = (patch: Partial<Draft>) => {
    setDraft({ ...draft, ...patch });
    setDirty(true);
  };
  const listening = part === "P3" || part === "P4";
  const [minQ, maxQ] = GROUP_SIZE_RANGE[part] ?? [1, 1];
  const partTypes = types.filter(
    (t) =>
      !t.applicableParts || t.applicableParts.includes(Number(part.slice(1))),
  );
  const statuses = draft.questions
    .map((q) => q.reviewStatus)
    .filter(Boolean) as ReviewStatus[];
  const pendingIds = draft.questions
    .filter((q) => q.id && q.reviewStatus === "pending")
    .map((q) => q.id!);
  // Câu AI thuộc kho đề: người duyệt phải chốt độ khó (giá trị khởi đầu khi tính điểm dự đoán)
  const confirmDifficulty =
    draft.source === "ai" &&
    draft.questions.some((q) => q.pool === "exam" && !q.difficultyConfirmedAt);

  const save = async (submit: boolean) => {
    setBusy(true);
    try {
      if (isGroup) {
        const body = JSON.stringify(
          groupPayload(withDefaults(draft), partId, submit),
        );
        const res = draft.groupId
          ? await fetchApi(`/content-svc/questions/groups/${draft.groupId}`, {
              method: "PUT",
              body,
            })
          : await fetchApi("/content-svc/questions/groups", {
              method: "POST",
              body,
            });
        sendLabelFeedback(part, res.questions ?? [], draft.questions);
        setDraft(draftFromGroup(res));
        if (!draft.groupId)
          router.replace(
            `/dashboard/content/questions/group/${res.passage.id}`,
          );
      } else {
        const q0 = draft.questions[0];
        const body = JSON.stringify(singlePayload(draft, partId, submit));
        const res = q0.id
          ? await fetchApi(`/content-svc/questions/${q0.id}`, {
              method: "PATCH",
              body,
            })
          : await fetchApi("/content-svc/questions", { method: "POST", body });
        sendLabelFeedback(part, [res], draft.questions);
        setDraft(draftFromSingle(res));
        if (!q0.id) router.replace(`/dashboard/content/questions/${res.id}`);
      }
      setDirty(false);
      toast.success(submit ? "Đã gửi duyệt" : "Đã lưu nháp");
    } catch {
      // fetchApi đã báo lỗi kèm lý do
    } finally {
      setBusy(false);
    }
  };

  const review = async (status: "approved" | "rejected", reason?: string) => {
    setBusy(true);
    const ids = draft.questions.map((q) => q.id).filter(Boolean) as string[];
    const failed: string[] = [];
    for (const qid of ids) {
      const dq = draft.questions.find((q) => q.id === qid);
      const confirm =
        status === "approved" && confirmDifficulty && difficultyChecked
          ? { difficultyConfirmed: true, difficulty: dq?.difficulty || undefined }
          : {};
      try {
        await fetchApi(`/content-svc/questions/${qid}/review`, {
          method: "PATCH",
          body: JSON.stringify({ status, reason, ...confirm }),
          silent: true,
        });
      } catch (e) {
        failed.push(
          ...((e as ApiError).issues?.length
            ? (e as ApiError).issues
            : [(e as Error).message]),
        );
      }
    }
    setBusy(false);
    setRejecting(null);
    if (failed.length)
      toast.error("Chưa duyệt được hết", {
        description: [...new Set(failed)].slice(0, 4).join(" "),
      });
    else
      toast.success(
        status === "approved" ? "Đã duyệt" : "Đã trả lại kèm lý do",
      );
    const res = isGroup
      ? draftFromGroup(
          await fetchApi(`/content-svc/questions/groups/${draft.groupId}`),
        )
      : draftFromSingle(await fetchApi(`/content-svc/questions/${ids[0]}`));
    setDraft(res);
  };

  const setQuestion = (i: number, q: Draft["questions"][number]) =>
    update({ questions: draft.questions.map((x, j) => (j === i ? q : x)) });
  const moveQuestion = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= draft.questions.length) return;
    const qs = [...draft.questions];
    [qs[i], qs[j]] = [qs[j], qs[i]];
    const cs = [...collapsed];
    [cs[i], cs[j]] = [cs[j], cs[i]];
    setCollapsed(cs);
    update({ questions: qs });
  };
  const isCollapsed = (i: number) => collapsed[i] ?? false;
  const toggleQuestion = (i: number) =>
    setCollapsed(
      draft.questions.map((_, j) =>
        j === i ? !isCollapsed(j) : isCollapsed(j),
      ),
    );
  const setAll = (value: boolean) => {
    setPassageOpen(!value);
    setCollapsed(draft.questions.map(() => value));
  };

  const aiContext = listening
    ? { transcript: draft.transcript }
    : isGroup
      ? {
          passage: draft.documents
            .map((d) => d.content)
            .filter((c) => c.trim())
            .join("\n\n---\n\n"),
        }
      : {};
  const transcriptAudio = async () => {
    setTtsBusy(true);
    try {
      const { audioUrl } = await textToSpeech({
        part,
        transcript: draft.transcript,
      });
      update({ audioUrl });
      toast.success("Đã tạo audio từ transcript, nghe lại trước khi gửi duyệt");
    } catch {
      // fetchApi đã báo lỗi
    } finally {
      setTtsBusy(false);
    }
  };

  const aiPlan = completionPlan(draft, taxonomy, aiContext);
  const aiCalls = aiPlan.reduce((s, t) => s + t.calls, 0);
  const completeWithAi = async () => {
    let cur = draft;
    const done: string[] = [];
    for (const task of aiPlan) {
      setAiStep(task.label);
      try {
        cur = await task.run(cur);
        setDraft(cur);
        setDirty(true);
        done.push(task.label.toLowerCase());
      } catch {
        // fetchApi đã báo lỗi; dừng ở bước lỗi, giữ các bước đã xong
        break;
      }
    }
    setAiStep(null);
    if (done.length)
      toast.success(`AI đã ${done.join(", ")}`, {
        description: "Soát các ô có dấu AI rồi lưu / gửi duyệt.",
      });
  };

  const docInserts =
    part === "P6"
      ? draft.questions.map((_, i) => ({
          label: `{{${i + 1}}}`,
          text: `{{${i + 1}}}`,
          title: `Chỗ trống câu ${i + 1}`,
        }))
      : part === "P7"
        ? ["[1]", "[2]", "[3]", "[4]"].map((m) => ({
            label: m,
            text: m,
            title: "Vị trí chèn câu",
          }))
        : [];

  return (
    <div className="flex flex-col gap-4">
      {/* Tiêu đề + thao tác */}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Về ngân hàng"
          render={<Link href={`/dashboard/content/questions?part=${part}`} />}
          nativeButton={false}
        >
          <ArrowLeft />
        </Button>
        <h1 className="font-display text-2xl font-bold">
          {mode === "new" ? "Soạn mới" : "Sửa"} · Part {part.slice(1)}{" "}
          {PART_NAMES[part]}
        </h1>
        {draft.code && (
          <span className="font-mono text-sm text-muted-foreground">
            {draft.code}
          </span>
        )}
        {draft.source && draft.source !== "manual" && (
          <Badge variant="outline">{SOURCE_LABELS[draft.source]}</Badge>
        )}
        {statuses.length > 0 && <ReviewBadge status={groupStatus(statuses)} />}
        {dirty && (
          <span className="text-xs text-warning-foreground">Chưa lưu</span>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => setPreview(true)}>
            <Eye />
            Xem như học viên
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => save(false)}>
            Lưu nháp
          </Button>
          <Button
            variant="outline"
            disabled={busy || (check?.structure.length ?? 0) > 0}
            onClick={() => save(true)}
          >
            <Send />
            Gửi duyệt
          </Button>
          {isAdmin && pendingIds.length > 0 && !dirty && (
            <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setRejecting("")}
              >
                <Undo2 />
                Trả lại
              </Button>
              {confirmDifficulty && (
                <label
                  className="flex items-center gap-2 rounded-lg border border-warning/60 bg-warning/10 px-2.5 text-sm"
                  title="Câu AI thuộc kho đề: độ khó là giá trị khởi đầu khi tính điểm dự đoán, cần người duyệt chốt."
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--primary)]"
                    checked={difficultyChecked}
                    onChange={(e) => setDifficultyChecked(e.target.checked)}
                  />
                  Đã kiểm tra độ khó
                  {(() => {
                    const d = draft.questions.find((q) => q.pool === "exam")?.difficulty;
                    return d ? ` (${DIFFICULTY_LABELS[d] ?? d})` : "";
                  })()}
                </label>
              )}
              <Button
                disabled={
                  busy ||
                  (check?.approval.length ?? 0) > 0 ||
                  (confirmDifficulty && !difficultyChecked)
                }
                onClick={() => review("approved")}
              >
                <Check />
                Duyệt
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-4">
          {isGroup && (
            <section
              className={cn(
                "flex flex-col gap-4 rounded-xl border bg-card p-4",
                !passageOpen && "py-2.5",
              )}
            >
              <button
                type="button"
                onClick={() => setPassageOpen(!passageOpen)}
                aria-expanded={passageOpen}
                className="flex min-w-0 cursor-pointer items-center gap-2 text-left"
              >
                <ChevronRight
                  className={cn(
                    "size-4 shrink-0 text-muted-foreground transition-transform",
                    passageOpen && "rotate-90",
                  )}
                />
                <h2 className="shrink-0 font-display text-base font-bold">
                  {listening ? "Bài nghe" : "Đoạn văn"}
                </h2>
                {!passageOpen && (
                  <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                    {passageSummary(draft, listening)}
                  </span>
                )}
              </button>
              {passageOpen && (
                <>
                  <div className="grid gap-4 md:grid-cols-2">
                    {/* Bộ nhiều văn bản: mỗi văn bản chọn loại riêng, câu dẫn ghép từ các loại đó */}
                    {draft.documents.length > 1 && !listening ? (
                      <Field label="Loại văn bản">
                        <span className="text-sm text-muted-foreground">
                          Chọn riêng cho từng văn bản bên dưới.
                        </span>
                      </Field>
                    ) : part === "P3" ? null : (
                      <Field
                        label={listening ? "Loại bài nghe" : "Loại văn bản"}
                        hint="Dùng để ghép “refer to the following …”."
                      >
                        <select
                          value={draft.typeId ?? ""}
                          onChange={(e) =>
                            update({
                              typeId: e.target.value
                                ? Number(e.target.value)
                                : null,
                            })
                          }
                          className="h-9 rounded-lg border bg-card px-2 text-sm"
                        >
                          <option value="">Chưa chọn</option>
                          {partTypes.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                              {t.labelEn ? ` · ${t.labelEn}` : ""}
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                    {part === "P3" && (
                      <Field label="Số người nói" required>
                        <div className="flex gap-2">
                          {[2, 3].map((n) => (
                            <Button
                              key={n}
                              type="button"
                              variant={
                                draft.speakerCount === n ? "default" : "outline"
                              }
                              onClick={() =>
                                update({ speakerCount: n as 2 | 3 })
                              }
                            >
                              {n} người
                            </Button>
                          ))}
                        </div>
                      </Field>
                    )}
                    {part === "P7" && (
                      <Field
                        label="Số văn bản"
                        hint="Bài đơn: 1 văn bản, 2–4 câu. Bộ đôi / ba: 2–3 văn bản, 5 câu."
                      >
                        <div className="flex gap-2">
                          {[1, 2, 3].map((n) => (
                            <Button
                              key={n}
                              type="button"
                              variant={
                                draft.documents.length === n
                                  ? "default"
                                  : "outline"
                              }
                              onClick={() =>
                                update({
                                  documents: Array.from(
                                    { length: n },
                                    (_, i) =>
                                      draft.documents[i] ?? {
                                        type: "",
                                        content: "",
                                        translation: "",
                                      },
                                  ),
                                })
                              }
                            >
                              {n}
                            </Button>
                          ))}
                        </div>
                      </Field>
                    )}
                  </div>

                  {listening ? (
                    <>
                      <Field
                        label="Transcript"
                        required
                        hint={
                          part === "P3"
                            ? "Mỗi lượt nói một dòng, bắt đầu bằng W: / M: / W2: / M2:"
                            : "Nội dung bài nói."
                        }
                      >
                        <MarkedTextarea
                          value={draft.transcript}
                          onChange={(v) => update({ transcript: v })}
                          rows={8}
                          inserts={
                            part === "P3"
                              ? (draft.speakerCount === 3
                                  ? ["W:", "M:", "W2:", "M2:"]
                                  : ["W:", "M:"]
                                ).map((s) => ({
                                  label: s,
                                  text: `\n${s} `,
                                }))
                              : []
                          }
                        />
                        {part === "P3" && (
                          <SpeakerMismatch
                            transcript={draft.transcript}
                            speakerCount={draft.speakerCount}
                            onFix={(n) => update({ speakerCount: n })}
                          />
                        )}
                      </Field>
                      <Field
                        label="Audio"
                        required
                        hint={
                          part === "P3"
                            ? "Tải file lên, hoặc tạo từ transcript: mỗi người nói một giọng."
                            : "Tải file lên, hoặc tạo từ transcript bằng một giọng đọc."
                        }
                        action={
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            disabled={ttsBusy || !draft.transcript.trim()}
                            onClick={transcriptAudio}
                          >
                            {ttsBusy ? (
                              <Loader2 className="animate-spin" />
                            ) : (
                              <Sparkles />
                            )}
                            AI tạo audio
                          </Button>
                        }
                      >
                        <MediaField
                          kind="audio"
                          folder="passages"
                          value={draft.audioUrl}
                          onChange={(v) => update({ audioUrl: v })}
                        />
                      </Field>
                      <Field
                        label="Graphic (tùy chọn)"
                        hint="Bảng, bản đồ, lịch… cho câu có dạng “graphic”."
                      >
                        <MediaField
                          kind="image"
                          folder="passages"
                          value={draft.imageUrl}
                          onChange={(v) => update({ imageUrl: v })}
                        />
                      </Field>
                    </>
                  ) : (
                    <>
                      {draft.documents.map((d, i) => (
                        <Field
                          key={i}
                          label={
                            draft.documents.length > 1
                              ? `Văn bản ${i + 1}`
                              : "Nội dung"
                          }
                          required
                          hint={
                            part === "P6"
                              ? "Đánh dấu chỗ trống của từng câu bằng {{1}}…{{4}} (bấm nút trên thanh)."
                              : "Nếu có câu chèn câu, đánh dấu vị trí [1] [2] [3] [4]."
                          }
                        >
                          {draft.documents.length > 1 && (
                            <select
                              value={d.type}
                              onChange={(e) =>
                                update({
                                  documents: draft.documents.map((x, j) =>
                                    j === i
                                      ? { ...x, type: e.target.value }
                                      : x,
                                  ),
                                })
                              }
                              className="h-8 w-60 rounded-lg border bg-card px-2 text-sm"
                              aria-label={`Loại văn bản ${i + 1}`}
                            >
                              <option value="">Loại văn bản…</option>
                              {partTypes.map((t) => (
                                <option key={t.id} value={t.code}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                          )}
                          {/<\/?(p|strong|br)\b/i.test(d.content) && (
                            <span className="text-xs text-muted-foreground">
                              Nội dung dữ liệu mẫu ở định dạng HTML cũ, trang
                              làm bài đang hiển thị trực tiếp nên giữ nguyên thẻ
                              khi sửa.
                            </span>
                          )}
                          <MarkedTextarea
                            value={d.content}
                            onChange={(v) =>
                              update({
                                documents: draft.documents.map((x, j) =>
                                  j === i ? { ...x, content: v } : x,
                                ),
                              })
                            }
                            rows={8}
                            inserts={docInserts}
                          />
                          <textarea
                            value={d.translation}
                            onChange={(e) =>
                              update({
                                documents: draft.documents.map((x, k) =>
                                  k === i
                                    ? { ...x, translation: e.target.value }
                                    : x,
                                ),
                              })
                            }
                            rows={3}
                            placeholder={
                              draft.documents.length > 1
                                ? `Bản dịch văn bản ${i + 1} (tùy chọn)`
                                : "Bản dịch (tùy chọn)"
                            }
                            aria-label={`Bản dịch văn bản ${i + 1}`}
                            className="rounded-lg border border-dashed bg-card px-3 py-2 text-sm leading-6 outline-none focus:ring-3 focus:ring-ring/30"
                          />
                        </Field>
                      ))}
                      {part === "P7" && (
                        <Field
                          label="Ảnh kèm (tùy chọn)"
                          hint="Form, bảng, quảng cáo dạng ảnh."
                        >
                          <MediaField
                            kind="image"
                            folder="passages"
                            value={draft.imageUrl}
                            onChange={(v) => update({ imageUrl: v })}
                          />
                        </Field>
                      )}
                    </>
                  )}
                  {listening && (
                    <Field label="Bản dịch transcript (tùy chọn)">
                      <textarea
                        value={draft.translation}
                        onChange={(e) =>
                          update({ translation: e.target.value })
                        }
                        rows={3}
                        className="rounded-lg border bg-card px-3 py-2 text-sm leading-6 outline-none focus:ring-3 focus:ring-ring/30"
                      />
                    </Field>
                  )}
                </>
              )}
            </section>
          )}

          {isGroup && (
            <div className="flex items-center gap-2 px-1">
              <h2 className="font-display text-base font-bold">
                Câu hỏi ({draft.questions.length})
              </h2>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ml-auto"
                onClick={() => setAll(false)}
              >
                <ChevronsUpDown />
                Mở tất cả
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setAll(true)}
              >
                <ChevronsDownUp />
                Thu gọn tất cả
              </Button>
            </div>
          )}

          {draft.questions.map((q, i) => (
            <QuestionCard
              key={q.id ?? `new-${i}`}
              part={part}
              index={i}
              q={q}
              onChange={(v) => setQuestion(i, v)}
              taxonomy={taxonomy}
              aiContext={aiContext}
              inGroup={isGroup}
              collapsed={isGroup && isCollapsed(i)}
              onToggle={isGroup ? () => toggleQuestion(i) : undefined}
              onMove={
                isGroup && draft.questions.length > 1
                  ? (dir) => moveQuestion(i, dir)
                  : undefined
              }
              onRemove={
                isGroup && draft.questions.length > minQ
                  ? () => {
                      setCollapsed(collapsed.filter((_, j) => j !== i));
                      update({
                        questions: draft.questions.filter((_, j) => j !== i),
                      });
                    }
                  : undefined
              }
            />
          ))}
          {isGroup && draft.questions.length < maxQ && (
            <Button
              variant="outline"
              className="self-start"
              onClick={() => {
                setCollapsed([
                  ...draft.questions.map((_, j) => isCollapsed(j)),
                  false,
                ]);
                update({
                  questions: [...draft.questions, emptyQuestion(part)],
                });
              }}
            >
              <Plus />
              Thêm câu ({draft.questions.length}/{maxQ})
            </Button>
          )}
        </div>

        {/* Kiểm tra trực tiếp */}
        <aside className="flex flex-col gap-3 lg:sticky lg:top-4 lg:self-start">
          <section className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-[13px]">
            <h2 className="text-sm font-bold">Để gửi duyệt</h2>
            <IssueList
              items={check?.structure}
              ok="Đủ cấu trúc theo chuẩn Part"
              kind="block"
            />
            <h2 className="mt-2 text-sm font-bold">Để được duyệt</h2>
            <IssueList
              items={check?.approval}
              ok="Đủ nhãn và giải thích"
              kind="warn"
            />
            {aiPlan.length > 0 && (
              <div className="mt-2 flex flex-col gap-1.5 border-t pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={aiStep !== null || busy}
                  onClick={completeWithAi}
                >
                  {aiStep ? <Loader2 className="animate-spin" /> : <Sparkles />}
                  {aiStep ? `${aiStep}…` : "AI làm phần còn thiếu"}
                </Button>
                <span className="text-xs leading-4 text-muted-foreground">
                  {aiPlan.map((t) => t.label).join(" · ")}
                  {aiCalls ? ` (≈ ${aiCalls} lượt AI)` : ""}. Ô đã nhập giữ nguyên.
                </span>
              </div>
            )}
          </section>
          <p className="px-1 text-xs leading-5 text-muted-foreground">
            Lưu nháp lúc nào cũng được. Gửi duyệt cần đủ cấu trúc; admin duyệt
            khi đủ độ khó, chủ đề và giải thích. Sửa câu đã duyệt (chưa nằm
            trong đề publish) sẽ quay về Chờ duyệt.
          </p>
        </aside>
      </div>

      <Dialog open={preview} onOpenChange={setPreview}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Xem như học viên</DialogTitle>
            <DialogDescription>
              Nội dung, media và đáp án đúng theo bản đang soạn (chưa cần lưu).
            </DialogDescription>
          </DialogHeader>
          <ItemPreview
            group={
              isGroup
                ? {
                    content: listening ? draft.transcript : undefined,
                    transcript: draft.transcript,
                    audioUrl: draft.audioUrl,
                    imageUrl: draft.imageUrl,
                    documents: listening ? null : draft.documents,
                  }
                : null
            }
            questions={draft.questions.map((q, i) => ({
              ...q,
              id: q.id ?? `q${i}`,
            }))}
          />
        </DialogContent>
      </Dialog>

      <Dialog
        open={rejecting !== null}
        onOpenChange={(o) => !o && setRejecting(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Trả lại cho người soạn</DialogTitle>
            <DialogDescription>
              Ghi rõ cần sửa gì; người soạn thấy lý do ngay trong trình soạn.
            </DialogDescription>
          </DialogHeader>
          <textarea
            value={rejecting ?? ""}
            onChange={(e) => setRejecting(e.target.value)}
            rows={4}
            className="rounded-lg border bg-card px-3 py-2 text-sm outline-none focus:ring-3 focus:ring-ring/30"
            placeholder="Vd. Đáp án B và C đều đúng, sửa lại phương án nhiễu."
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRejecting(null)}>
              Hủy
            </Button>
            <Button
              disabled={!rejecting?.trim() || busy}
              onClick={() => review("rejected", rejecting!.trim())}
            >
              Trả lại
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Tóm tắt đoạn văn / bài nghe khi thu gọn */
/** Nhãn người nói ở đầu dòng transcript Part 3 (W, M, W2, M2) */
function transcriptSpeakers(transcript: string) {
  return [
    ...new Set(
      [...transcript.matchAll(/^\s*([WM]2?)\s*:/gm)].map((m) => m[1]),
    ),
  ];
}

/** Báo ngay khi transcript có số người nói khác lựa chọn (server cũng chặn khi gửi duyệt) */
function SpeakerMismatch({
  transcript,
  speakerCount,
  onFix,
}: {
  transcript: string;
  speakerCount: 2 | 3 | null;
  onFix: (n: 2 | 3) => void;
}) {
  const speakers = transcriptSpeakers(transcript);
  if (speakers.length < 2 || speakers.length === speakerCount) return null;
  return (
    <p className="flex flex-wrap items-center gap-2 text-xs text-warning-foreground">
      <AlertTriangle className="size-3.5" />
      Transcript có {speakers.length} người nói ({speakers.join(", ")}) nhưng
      đang chọn {speakerCount ?? "?"} người.
      {speakers.length <= 3 ? (
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => onFix(speakers.length as 2 | 3)}
        >
          Đổi thành {speakers.length} người
        </Button>
      ) : (
        <span>Hội thoại Part 3 tối đa 3 người.</span>
      )}
    </p>
  );
}

function passageSummary(d: Draft, listening: boolean) {
  if (listening) {
    const first = d.transcript.split("\n").find((l) => l.trim()) ?? "";
    return [d.audioUrl ? "có audio" : "chưa có audio", first.slice(0, 90)]
      .filter(Boolean)
      .join(" · ");
  }
  const docs = d.documents.filter((x) => x.content.trim());
  const text =
    docs[0]?.content
      .replace(/<[^>]+>|\*\*/g, " ")
      .replace(/\s+/g, " ")
      .trim() ?? "";
  return `${docs.length} văn bản · ${text.slice(0, 90) || "chưa có nội dung"}`;
}

function checkPayload(d: Draft, partId: number) {
  if (GROUP_PARTS.includes(d.part))
    return { ...groupPayload(d, partId), legacy: d.source === "mock" };
  const q = d.questions[0];
  return {
    partId,
    imageUrl: q.imageUrl || undefined,
    questions: [
      {
        content: q.content,
        audioUrl: q.audioUrl || undefined,
        explanation: q.explanation || undefined,
        difficulty: q.difficulty || undefined,
        grammarTopicIds: q.grammarTopicIds,
        vocabTopicIds: q.vocabTopicIds,
        questionFormatIds: q.questionFormatIds,
        choices: q.choices,
      },
    ],
  };
}

function groupStatus(s: ReviewStatus[]): ReviewStatus {
  if (s.includes("rejected")) return "rejected";
  if (s.includes("draft")) return "draft";
  if (s.includes("pending")) return "pending";
  return "approved";
}

/** Gom "Câu 1: X", "Câu 2: X" thành "Câu 1, 2: X" để checklist không lặp. */
function groupIssues(items: string[]) {
  const byMsg = new Map<string, string[]>();
  const order: string[] = [];
  for (const m of items) {
    const hit = m.match(/^Câu (\d+): (.+)$/);
    const key = hit ? hit[2] : m;
    if (!byMsg.has(key)) {
      byMsg.set(key, []);
      order.push(key);
    }
    if (hit) byMsg.get(key)!.push(hit[1]);
  }
  return order.map((k) =>
    byMsg.get(k)!.length ? `Câu ${byMsg.get(k)!.join(", ")}: ${k}` : k,
  );
}

function IssueList({
  items,
  ok,
  kind,
}: {
  items?: string[];
  ok: string;
  kind: "block" | "warn";
}) {
  if (!items)
    return <span className="text-muted-foreground">Đang kiểm tra…</span>;
  items = groupIssues(items);
  if (!items.length)
    return (
      <p className="flex items-center gap-1.5 text-success">
        <Check className="size-4" /> {ok}
      </p>
    );
  return (
    <>
      {items.map((m) => (
        <p
          key={m}
          className={cn(
            "flex gap-1.5 leading-5",
            kind === "warn" && "text-muted-foreground",
          )}
        >
          {kind === "block" ? (
            <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
          ) : (
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />
          )}
          {m}
        </p>
      ))}
    </>
  );
}

/** Soạn mới mà chưa chọn Part */
function PartPicker() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <h1 className="font-display text-2xl font-bold">Soạn câu hỏi mới</h1>
      <p className="text-sm text-muted-foreground">
        Chọn Part trước; form sẽ đổi theo chuẩn của Part đó.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {(["P1", "P2", "P3", "P4", "P5", "P6", "P7"] as PartCode[]).map((c) => (
          <Link
            key={c}
            href={`/dashboard/content/questions/new?part=${c}`}
            className="flex flex-col rounded-lg border bg-card p-3 hover:bg-muted/40"
          >
            <span className="text-sm font-semibold">
              Part {c.slice(1)} · {PART_NAMES[c]}
            </span>
            <span className="text-xs text-muted-foreground">
              {GROUP_PARTS.includes(c) ? "Nhóm câu" : "Câu lẻ"}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
