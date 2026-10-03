"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  Headphones,
  Library,
  Pencil,
  Plus,
  Trash2,
  Wand2,
  X,
  XCircle,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RowsSkeleton } from "@/components/lexgo/empty-state";
import { CraneIcon } from "@/components/lexgo/crane-icon";
import { ReviewBadge } from "@/components/admin/status";
import { ConfirmModal } from "@/components/admin/content/shared/confirm-modal";
import { ItemPreview, type PreviewGroup, type PreviewQuestion } from "@/components/admin/bank/item-preview";
import { fetchApi } from "@/lib/api";
import { PART_NAMES, SOURCE_LABELS, type Part, type PartCode } from "@/lib/content";
import { cn } from "@/lib/utils";
import { ItemPicker } from "./item-picker";
import { AiFill } from "./ai-fill";
import { ReleaseDialog } from "./release-dialog";
import {
  TEST_STATUS,
  TEST_TYPE_LABELS,
  partFilled,
  type BuilderData,
  type BuilderItem,
  type PartProgress,
  requiredPool,
} from "./types";

const FORMAT_LABELS: Record<string, string> = {
  graphic: "graphic",
  "implied-meaning": "hàm ý",
  "sentence-insertion": "chèn câu",
  "cross-reference": "nối văn bản",
  "not-true": "NOT",
};

/** Trình tạo đề theo khung (docs/chuan_de_toeic_lr.md §2): tiến độ từng Part, ô trống, kiểm tra publish. */
export function TestBuilder({ id }: { id: string }) {
  const router = useRouter();
  const [data, setData] = useState<BuilderData | null>(null);
  const [parts, setParts] = useState<Part[]>([]);
  const [active, setActive] = useState<PartCode | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [duration, setDuration] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [copyName, setCopyName] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);

  const load = useCallback(
    () =>
      fetchApi(`/content-svc/tests/${id}/builder`)
        .then((d: BuilderData) => {
          setData(d);
          setDuration(String(d.test.durationMinutes ?? ""));
        })
        .catch(() => setData(null)),
    [id],
  );

  useEffect(() => {
    load();
    fetchApi("/content-svc/taxonomy/parts").then(setParts).catch(() => {});
  }, [load]);

  if (!data || duration === null) return <RowsSkeleton rows={10} />;

  const { test } = data;
  const editable = test.status === "draft";
  const current = data.parts.find((p) => p.code === active) ?? data.parts[0] ?? null;
  const anyRemaining = data.parts.some((p) => (remainingOf(p) ?? 0) > 0);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(ok);
      await load();
    } catch {
      // fetchApi đã báo lỗi kèm lý do
    } finally {
      setBusy(false);
    }
  };

  const patch = (body: object, ok: string) =>
    run(() => fetchApi(`/content-svc/tests/${id}`, { method: "PATCH", body: JSON.stringify(body) }), ok);
  const saveTitle = async () => {
    const title = titleDraft?.trim();
    if (!title || title === test.title) return setTitleDraft(null);
    await patch({ title }, "Đã đổi tên đề");
    setTitleDraft(null);
  };
  const setStatus = (status: "published" | "archived") =>
    run(
      () => fetchApi(`/content-svc/tests/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
      status === "published" ? "Đã publish đề" : "Đã lưu trữ đề",
    );
  // Để trống → backend tự đặt "Tên gốc (bản sao N)" không trùng
  const openDuplicate = () => setCopyName("");
  const duplicate = async () => {
    setBusy(true);
    try {
      const copy = await fetchApi(`/content-svc/tests/${id}/duplicate`, {
        method: "POST",
        body: JSON.stringify({ title: copyName?.trim() || undefined }),
      });
      toast.success("Đã nhân bản thành bản nháp mới");
      setCopyName(null);
      router.push(`/dashboard/content/tests/${copy.id}`);
    } catch {
      setBusy(false);
    }
  };
  const remove = async () => {
    try {
      await fetchApi(`/content-svc/tests/${id}`, { method: "DELETE" });
      toast.success("Đã xóa đề nháp");
      router.push("/dashboard/content/tests");
    } catch {
      setConfirmDelete(false);
    }
  };
  const autofill = () =>
    run(async () => {
      const res = await fetchApi(`/content-svc/tests/${id}/autofill`, { method: "POST" });
      if (res.added) toast.success(`Đã tự lấp ${res.added} câu từ ngân hàng`);
      else toast.info("Không có câu phù hợp để lấp thêm");
      if (res.shortages?.length) toast.warning("Ngân hàng chưa đủ câu", { description: res.shortages.join(" ") });
    });
  const removeItem = (item: BuilderItem) =>
    run(
      () =>
        fetchApi(`/content-svc/tests/${id}/questions/remove`, {
          method: "POST",
          body: JSON.stringify({ questionIds: item.questionIds }),
        }),
      `Đã gỡ ${item.code ?? "mục"} khỏi đề`,
    );
  /** Đổi chỗ 2 mục kề nhau trong một Part rồi gửi lại toàn bộ thứ tự */
  const move = (part: PartProgress, index: number, dir: -1 | 1) => {
    const items = [...part.items];
    [items[index], items[index + dir]] = [items[index + dir], items[index]];
    const all = data.parts.flatMap((p) => (p.code === part.code ? items : p.items));
    const orders = all.flatMap((it) => it.questionIds).map((questionId, i) => ({ questionId, orderNo: i + 1 }));
    return run(() =>
      fetchApi(`/content-svc/tests/${id}/questions/reorder`, { method: "PATCH", body: JSON.stringify({ orders }) }),
    );
  };

  const durationDirty = (Number(duration) || null) !== (test.durationMinutes ?? null);
  const remaining = current ? remainingOf(current) : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Tiêu đề (bấm để đổi tên) + thao tác */}
      <div className="flex flex-wrap items-center gap-3">
        {titleDraft !== null ? (
          <form
            className="flex min-w-72 flex-1 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              saveTitle();
            }}
          >
            <Input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setTitleDraft(null)}
              className="h-10 font-display text-xl font-bold"
              aria-label="Tên đề"
            />
            <Button type="submit" size="icon" aria-label="Lưu tên" disabled={busy}>
              <Check />
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label="Hủy" onClick={() => setTitleDraft(null)}>
              <X />
            </Button>
          </form>
        ) : (
          <button
            onClick={() => setTitleDraft(test.title)}
            className="group flex cursor-pointer items-center gap-2 text-left"
            title="Đổi tên đề"
          >
            <h1 className="font-display text-2xl font-bold">{test.title}</h1>
            <Pencil className="size-4 text-muted-foreground opacity-50 transition-opacity group-hover:opacity-100" />
          </button>
        )}
        <Badge variant="outline">{TEST_TYPE_LABELS[test.type]}</Badge>
        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium">
          <span className={cn("size-2 rounded-full", TEST_STATUS[test.status].dot)} />
          {TEST_STATUS[test.status].label}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            variant="ghost"
            render={<a href={`/exam/${id}?mode=practice`} target="_blank" rel="noreferrer" />}
            nativeButton={false}
          >
            <ExternalLink />
            Xem như học viên
          </Button>
          <Button variant="outline" disabled={busy} onClick={openDuplicate}>
            <Copy />
            Nhân bản
          </Button>
          {editable && (
            <Button variant="outline" disabled={busy} onClick={() => setConfirmDelete(true)}>
              <Trash2 />
              Xóa
            </Button>
          )}
          {test.status === "published" && (
            <Button variant="outline" disabled={busy} onClick={() => setStatus("archived")}>
              Lưu trữ
            </Button>
          )}
          {test.status === "archived" && requiredPool(test) === "exam" && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setReleaseOpen(true)}
              title="Câu của đề không còn trong đề đo nào khác chuyển sang kho luyện"
            >
              Công bố thành câu luyện
            </Button>
          )}
          {test.status !== "published" && (
            <Button disabled={busy || data.blocking.length > 0} onClick={() => setStatus("published")}>
              <Check />
              Publish
            </Button>
          )}
        </div>
      </div>

      {!editable && (
        <p className="rounded-lg border bg-muted/50 px-3 py-2 text-[13px] text-muted-foreground">
          Đề đã {test.status === "published" ? "publish" : "lưu trữ"} nên không đổi được danh sách câu (có thể đã có
          bài làm) và không xóa được. Muốn sửa thì bấm <b>Nhân bản</b> để tạo bản nháp mới.
        </p>
      )}

      <div className="grid min-w-0 gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* Cột trái: thời lượng, khung, kiểm tra */}
        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-2 rounded-xl border bg-card p-4">
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              Thời lượng (phút)
              <div className="flex gap-2">
                <Input type="number" min={1} value={duration} onChange={(e) => setDuration(e.target.value)} />
                <Button
                  disabled={!durationDirty || busy}
                  onClick={() => patch({ durationMinutes: Number(duration) || undefined }, "Đã lưu thời lượng")}
                >
                  Lưu
                </Button>
              </div>
            </label>
            <span className="text-xs text-muted-foreground">
              {test.totalQuestions} câu · kỹ năng {skillLabel(test.skill)}
              {test.type !== "full_test" && editable && ". Thời lượng tự tính lại khi thêm / gỡ câu."}
            </span>
          </section>

          <section className="flex flex-col overflow-hidden rounded-xl border bg-card">
            <div className="flex items-center gap-2 border-b px-4 py-2">
              <h2 className="text-sm font-bold">Khung đề</h2>
              {editable && anyRemaining && (
                <Button
                  size="sm"
                  variant="outline"
                  className="ml-auto"
                  disabled={busy}
                  onClick={autofill}
                  title="Lấp các ô trống bằng câu đã duyệt, ít được dùng nhất, đúng cấu trúc từng Part"
                >
                  <Wand2 />
                  Tự lấp khung
                </Button>
              )}
            </div>
            {data.parts.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">Đề chưa có câu nào.</p>}
            {data.parts.map((p) => (
              <button
                key={p.code}
                onClick={() => setActive(p.code)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 border-b px-4 py-2.5 text-left text-sm last:border-0 hover:bg-muted/40",
                  current?.code === p.code && "bg-primary/5",
                )}
              >
                <span className="font-semibold whitespace-nowrap">Part {p.code.slice(1)}</span>
                <span className="truncate text-xs text-muted-foreground">{PART_NAMES[p.code]}</span>
                <span className="ml-auto flex items-center gap-1.5 text-[13px] whitespace-nowrap tabular-nums">
                  {partFilled(p) ? (
                    <Check className="size-3.5 text-success" />
                  ) : (
                    <span className="size-1.5 rounded-full bg-warning" />
                  )}
                  {progressText(p)}
                </span>
              </button>
            ))}
          </section>

          {editable && <AiFill testId={test.id} pool={requiredPool(test)} missing={data.missing ?? []} />}

          <section className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-[13px]">
            <h2 className="text-sm font-bold">Kiểm tra trước khi publish</h2>
            {data.blocking.length === 0 && (
              <p className="flex items-center gap-1.5 text-success">
                <Check className="size-4" /> Không có lỗi chặn
              </p>
            )}
            {data.blocking.map((b) => (
              <p key={b} className="flex gap-1.5 leading-5">
                <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                {b}
              </p>
            ))}
            {data.warnings.map((w) => (
              <p key={w} className="flex gap-1.5 leading-5 text-muted-foreground">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />
                {w}
              </p>
            ))}
          </section>
        </div>

        {/* Cột phải: các mục của Part đang chọn */}
        <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
          {current ? (
            <>
              <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
                <h2 className="font-display text-lg font-bold">
                  Part {current.code.slice(1)} · {PART_NAMES[current.code]}
                </h2>
                <span className="text-sm text-muted-foreground tabular-nums">{progressText(current)}</span>
                {editable && (
                  <Button size="sm" variant="outline" className="ml-auto" onClick={() => setPickerOpen(true)}>
                    <Library />
                    Chọn từ ngân hàng
                  </Button>
                )}
              </div>
              {current.items.map((it, i) => (
                <ItemRow
                  key={it.id}
                  item={it}
                  editable={editable && !busy}
                  first={i === 0}
                  last={i === current.items.length - 1}
                  onUp={() => move(current, i, -1)}
                  onDown={() => move(current, i, 1)}
                  onRemove={() => removeItem(it)}
                />
              ))}
              {editable && remaining != null && remaining > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-t border-dashed bg-muted/30 px-4 py-3 text-sm">
                  <span className="text-muted-foreground">
                    Còn trống <b className="text-foreground">{remaining}</b> {current.unit === "group" ? "nhóm" : "câu"}
                  </span>
                  <Button size="sm" variant="outline" className="ml-auto" onClick={() => setPickerOpen(true)}>
                    <Library />
                    Chọn từ ngân hàng
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    render={
                      <Link
                        href={
                          requiredPool(test) === "exam"
                            ? `/dashboard/content/exam-pool?part=${current.code}&count=${remaining}&testId=${test.id}`
                            : "/dashboard/content/practice-pool"
                        }
                      />
                    }
                    nativeButton={false}
                  >
                    <CraneIcon className="text-secondary" />
                    Sinh bằng AI
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    render={
                      <Link
                        href={`/dashboard/content/questions/new?part=${current.code}`}
                      />
                    }
                    nativeButton={false}
                  >
                    <Plus />
                    Soạn tay
                  </Button>
                </div>
              )}
              {current.items.length === 0 && !editable && (
                <p className="p-6 text-center text-sm text-muted-foreground">Part này chưa có câu nào.</p>
              )}
            </>
          ) : (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Đề chưa có khung. Đề rút gọn cần đặt số câu / nhóm cho từng Part khi tạo đề.
            </p>
          )}
        </section>
      </div>

      {current && (
        <ItemPicker
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          testId={id}
          part={current.code}
          partId={parts.find((p) => p.code === current.code)?.id}
          remaining={remaining}
          onAdded={load}
        />
      )}

      <Dialog open={copyName !== null} onOpenChange={(o) => !o && setCopyName(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nhân bản đề</DialogTitle>
            <DialogDescription>
              Tạo bản nháp mới với cùng khung và danh sách câu. Để trống thì hệ thống tự đặt tên theo số thứ tự.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={copyName ?? ""}
            onChange={(e) => setCopyName(e.target.value)}
            placeholder={`${test.title.replace(/\s*\(bản sao(?: \d+)?\)$/, "")} (bản sao …)`}
            aria-label="Tên bản sao"
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCopyName(null)}>
              Hủy
            </Button>
            <Button disabled={busy} onClick={duplicate}>
              Nhân bản
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReleaseDialog testId={test.id} open={releaseOpen} onOpenChange={setReleaseOpen} onDone={load} />
      <ConfirmModal
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Xóa đề nháp?"
        description="Đề nháp chưa từng publish nên chưa có học viên làm. Câu hỏi vẫn còn trong ngân hàng."
        confirmText="Xóa đề"
        variant="destructive"
        onConfirm={remove}
      />
    </div>
  );
}

function ItemRow({
  item,
  editable,
  first,
  last,
  onUp,
  onDown,
  onRemove,
}: {
  item: BuilderItem;
  editable: boolean;
  first: boolean;
  last: boolean;
  onUp: () => void;
  onDown: () => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<{ group?: PreviewGroup; questions: PreviewQuestion[] } | null>(null);
  const formats = [...new Set(item.formats)].filter((f) => FORMAT_LABELS[f]);

  const toggle = () => {
    setOpen((o) => !o);
    if (preview) return;
    // Nhóm: đoạn văn + câu con; câu lẻ: chi tiết câu (có đáp án đúng vì là API admin)
    const req =
      item.kind === "group"
        ? fetchApi(`/content-svc/passages/${item.id}`).then((p) => ({
            group: p as PreviewGroup,
            questions: [...(p.questions as PreviewQuestion[])].sort(
              (a, b) => item.questionIds.indexOf(a.id) - item.questionIds.indexOf(b.id),
            ),
          }))
        : fetchApi(`/content-svc/questions/${item.id}`).then((q) => ({ questions: [q as PreviewQuestion] }));
    req.then(setPreview).catch(() => setOpen(false));
  };

  return (
    <div className={cn("border-b last:border-0", open && "bg-muted/40")}>
      <div className="group flex items-center gap-3 px-4 py-2.5 text-sm">
        <button type="button" onClick={toggle} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left">
          <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
          <span className="w-20 shrink-0 font-mono text-[13px] font-semibold">{item.code ?? "—"}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate first-letter:uppercase">
              {item.kind === "group" ? (item.label ?? "Nhóm câu") : (item.label ?? "Chỉ có ảnh và audio")}
              {item.kind === "group" && <span className="text-muted-foreground"> · {item.size} câu</span>}
              {(item.documents ?? 0) > 1 && <span className="text-muted-foreground"> · {item.documents} văn bản</span>}
              {item.speakerCount === 3 && <span className="text-muted-foreground"> · 3 người nói</span>}
            </span>
            <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
              {item.source !== "manual" && <span>{SOURCE_LABELS[item.source]}</span>}
              {formats.map((f) => (
                <Badge key={f} variant="outline" className="h-4 px-1 text-[10px] font-normal">
                  {FORMAT_LABELS[f]}
                </Badge>
              ))}
              {item.missingAudio && (
                <span className="inline-flex items-center gap-1 text-destructive">
                  <Headphones className="size-3" /> thiếu audio
                </span>
              )}
            </span>
          </span>
        </button>
        <ReviewBadge status={item.status} />
        {editable && (
          <div className="flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <Button variant="ghost" size="icon-sm" aria-label="Lên" disabled={first} onClick={onUp}>
              <ArrowUp />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Xuống" disabled={last} onClick={onDown}>
              <ArrowDown />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Gỡ khỏi đề" onClick={onRemove}>
              <Trash2 />
            </Button>
          </div>
        )}
      </div>
      {open &&
        (preview ? (
          <ItemPreview className="px-4 pb-3" group={preview.group} questions={preview.questions} />
        ) : (
          <div className="px-4 pb-3">
            <RowsSkeleton rows={2} />
          </div>
        ))}
    </div>
  );
}

function remainingOf(p: PartProgress) {
  if (p.unit === "group" && p.target.groups != null) return p.target.groups - p.current.groups;
  if (p.target.questions != null) return p.target.questions - p.current.questions;
  return null;
}

function progressText(p: PartProgress) {
  if (p.unit === "group") {
    const g = p.target.groups != null ? `${p.current.groups}/${p.target.groups}` : `${p.current.groups}`;
    return `${g} nhóm · ${p.current.questions} câu`;
  }
  return p.target.questions != null ? `${p.current.questions}/${p.target.questions} câu` : `${p.current.questions} câu`;
}

function skillLabel(skill: string | null) {
  return skill === "listening" ? "Nghe" : skill === "reading" ? "Đọc" : skill === "mixed" ? "Nghe + Đọc" : "—";
}
