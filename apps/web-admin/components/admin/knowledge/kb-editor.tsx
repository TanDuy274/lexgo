"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/admin/editor/fields";
import { fetchApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  KB_BASE,
  KB_KIND_LABEL,
  type KbEntry,
  type KbKind,
  type KbStatus,
} from "./types";

type Option = { code: string; name: string };
type Draft = {
  title: string;
  kind: KbKind;
  parts: number[];
  grammarTopicCode: string;
  formatCode: string;
  content: string;
  examples: string;
  keywords: string;
  status: KbStatus;
};

const empty: Draft = {
  title: "",
  kind: "grammar",
  parts: [],
  grammarTopicCode: "",
  formatCode: "",
  content: "",
  examples: "",
  keywords: "",
  status: "draft",
};

const fromEntry = (e: KbEntry): Draft => ({
  title: e.title,
  kind: e.kind,
  parts: e.parts ?? [],
  grammarTopicCode: e.grammarTopicCode ?? "",
  formatCode: e.formatCode ?? "",
  content: e.content,
  examples: e.examples ?? "",
  keywords: e.keywords ?? "",
  status: e.status,
});

const TEXTAREA =
  "rounded-lg border bg-card px-3 py-2 text-sm leading-6 outline-none focus:ring-3 focus:ring-ring/30";
const SELECT = "h-9 rounded-lg border bg-card px-2 text-sm";

/** Thêm / sửa một mục tri thức. `entry = null` = thêm mới. Vector do server tạo khi lưu. */
export function KbEditor({
  open,
  entry,
  topics,
  formats,
  onClose,
  onSaved,
}: {
  open: boolean;
  entry: KbEntry | null;
  topics: Option[];
  formats: Option[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(entry ? fromEntry(entry) : empty);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setDraft((d) => ({ ...d, [k]: v }));

  const save = async () => {
    setBusy(true);
    try {
      const body = JSON.stringify({
        ...draft,
        grammarTopicCode: draft.grammarTopicCode || null,
        formatCode: draft.formatCode || null,
        examples: draft.examples.trim() || null,
        keywords: draft.keywords.trim() || null,
      });
      const res = await fetchApi(entry ? `${KB_BASE}/${entry.id}` : KB_BASE, {
        method: entry ? "PATCH" : "POST",
        body,
      });
      if (res?.vectorPending)
        // AI tạm dừng: nội dung đã lưu, chưa có vector nên AI chưa dùng mục này
        toast.warning("Đã lưu, nhưng AI đang tạm dừng nên chưa tạo được vector", {
          description: "AI chưa dùng mục này để trả lời. Khi AI chạy lại, bấm \"Tạo vector cho mục còn thiếu\" ở tab Độ phủ.",
        });
      else toast.success(entry ? "Đã lưu và cập nhật vector" : "Đã thêm mục tri thức");
      onSaved();
    } catch {
      // fetchApi đã báo lỗi (vd. nội dung quá ngắn, không tạo được vector)
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!entry) return;
    setBusy(true);
    try {
      await fetchApi(`${KB_BASE}/${entry.id}`, { method: "DELETE" });
      toast.success("Đã xóa");
      onSaved();
    } catch {
      // đã báo lỗi
    } finally {
      setBusy(false);
    }
  };

  const hasDetails = !!(
    entry?.grammarTopicCode ||
    entry?.formatCode ||
    entry?.examples ||
    entry?.keywords
  );
  const valid =
    draft.title.trim().length >= 3 && draft.content.trim().length >= 30;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {entry ? "Sửa mục tri thức" : "Thêm mục tri thức"}
          </DialogTitle>
          <DialogDescription>
            AI dùng mục này làm tham chiếu khi giải thích câu hỏi và khi AI
            Coach trả lời. Chỉ mục <b>Đã duyệt</b> được dùng. Viết ngắn gọn,
            đúng một điểm kiến thức, kèm ví dụ tiếng Anh.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <Field label="Tiêu đề" required>
            <Input
              value={draft.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder="Thể giả định sau ask / suggest / recommend that"
            />
          </Field>

          <Field label="Loại" required>
            <select
              value={draft.kind}
              onChange={(e) => set("kind", e.target.value as KbKind)}
              className={SELECT}
            >
              {Object.entries(KB_KIND_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Part áp dụng"
            hint="Không chọn = dùng chung cho mọi Part."
          >
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7].map((p) => {
                const on = draft.parts.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      set(
                        "parts",
                        on
                          ? draft.parts.filter((x) => x !== p)
                          : [...draft.parts, p].sort(),
                      )
                    }
                    className={cn(
                      "h-8 cursor-pointer rounded-lg border px-3 text-sm font-medium",
                      on
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card hover:bg-muted",
                    )}
                  >
                    Part {p}
                  </button>
                );
              })}
            </div>
          </Field>

          <Field
            label="Nội dung"
            required
            hint="Markdown giới hạn (in đậm, gạch đầu dòng). Tối thiểu 30 ký tự."
          >
            <textarea
              value={draft.content}
              onChange={(e) => set("content", e.target.value)}
              rows={7}
              className={TEXTAREA}
              placeholder="Sau các động từ ask, suggest, recommend, require… + that, động từ trong mệnh đề that để ở dạng nguyên mẫu (không chia theo chủ ngữ, không thêm -s)…"
            />
          </Field>
          <details
            className="group rounded-lg border px-3 py-2"
            open={hasDetails}
          >
            <summary className="cursor-pointer text-sm font-semibold">
              Thêm chi tiết{" "}
              <span className="font-normal text-muted-foreground">
                (chủ đề, dạng câu, ví dụ, từ khóa: giúp AI tìm đúng mục)
              </span>
            </summary>
            <div className="mt-3 flex flex-col gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Chủ đề ngữ pháp"
                  hint="Để AI ưu tiên đúng quy tắc của chủ đề câu hỏi."
                >
                  <select
                    value={draft.grammarTopicCode}
                    onChange={(e) => set("grammarTopicCode", e.target.value)}
                    className={SELECT}
                  >
                    <option value="">Không gắn</option>
                    {topics.map((t) => (
                      <option key={t.code} value={t.code}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Dạng câu">
                  <select
                    value={draft.formatCode}
                    onChange={(e) => set("formatCode", e.target.value)}
                    className={SELECT}
                  >
                    <option value="">Không gắn</option>
                    {formats.map((f) => (
                      <option key={f.code} value={f.code}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field
                label="Ví dụ"
                hint="Câu tiếng Anh kiểu đề TOEIC, mỗi ví dụ một dòng. Giúp AI khớp đúng câu hỏi."
              >
                <textarea
                  value={draft.examples}
                  onChange={(e) => set("examples", e.target.value)}
                  rows={3}
                  className={TEXTAREA}
                  placeholder="The manager asked that all staff attend the meeting."
                />
              </Field>
              <Field
                label="Từ khóa"
                hint="Ngăn bằng dấu phẩy, nên có từ khóa tiếng Anh."
              >
                <Input
                  value={draft.keywords}
                  onChange={(e) => set("keywords", e.target.value)}
                  placeholder="subjunctive, ask that, suggest that, bare infinitive"
                />
              </Field>
            </div>
          </details>

          <Field label="Trạng thái">
            <div className="flex gap-2">
              {(["draft", "published"] as KbStatus[]).map((s) => (
                <Button
                  key={s}
                  type="button"
                  variant={draft.status === s ? "default" : "outline"}
                  size="sm"
                  onClick={() => set("status", s)}
                >
                  {s === "draft" ? "Nháp" : "Đã duyệt"}
                </Button>
              ))}
            </div>
          </Field>
          {entry && !entry.embeddingModel && (
            <p className="text-xs text-warning-foreground">
              Mục này chưa có vector (lưu lúc AI tạm dừng) nên AI chưa dùng để trả lời. Lưu lại khi AI chạy để tạo vector.
            </p>
          )}
          {entry?.embeddingModel && (
            <p className="text-xs text-muted-foreground">
              Vector hiện tại tạo bằng <code>{entry.embeddingModel}</code>. Lưu
              thay đổi nội dung sẽ tạo lại vector.
            </p>
          )}
        </div>

        <DialogFooter className="flex-row items-center">
          {entry &&
            (confirmDelete ? (
              <Button
                variant="destructive"
                disabled={busy}
                onClick={remove}
                className="mr-auto"
              >
                Bấm lần nữa để xóa
              </Button>
            ) : (
              <Button
                variant="ghost"
                onClick={() => setConfirmDelete(true)}
                className="mr-auto"
              >
                <Trash2 />
                Xóa
              </Button>
            ))}
          <Button variant="ghost" onClick={onClose}>
            Hủy
          </Button>
          <Button disabled={busy || !valid} onClick={save}>
            {busy && <Loader2 className="animate-spin" />}
            {entry ? "Lưu" : "Thêm"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
