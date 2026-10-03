"use client";

import { useRef, useState } from "react";
import { Check, Loader2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { DraftChoice } from "./editor-types";

/** Nhãn + ô nhập, kèm dấu * và gợi ý nhỏ. */
/** Dấu ô do AI điền: người duyệt soát kỹ; mất khi người soạn sửa ô đó */
export function AiMark() {
  return (
    <span
      title="AI điền, chưa được người soạn sửa. Soát kỹ trước khi gửi duyệt."
      className="rounded-full bg-secondary/15 px-1.5 py-px text-[10px] font-bold tracking-wide text-secondary"
    >
      AI
    </span>
  );
}

export function Field({
  label,
  required,
  hint,
  children,
  className,
  action,
  ai,
}: {
  label: string;
  required?: boolean;
  /** Ô do AI điền, người soạn chưa sửa */
  ai?: boolean;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** Nút phụ bên phải nhãn (vd. nhờ AI) */
  action?: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex min-h-7 items-center gap-2">
        <span className="text-sm font-semibold">
          {label}
          {required && <span className="text-destructive"> *</span>}
        </span>
        {ai && <AiMark />}
        {action && <div className="ml-auto flex gap-1">{action}</div>}
      </div>
      {children}
      {hint && <span className="text-xs leading-4 text-muted-foreground">{hint}</span>}
    </div>
  );
}

/** Ô soạn văn bản có thanh chèn ký hiệu (chỗ trống, vị trí chèn câu, in đậm). */
export function MarkedTextarea({
  value,
  onChange,
  inserts = [],
  rows = 4,
  placeholder,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  /** Nút chèn: nhãn hiển thị → chuỗi chèn vào vị trí con trỏ */
  inserts?: { label: string; text: string; title?: string }[];
  rows?: number;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const insert = (text: string, wrap = false) => {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const selected = value.slice(start, end);
    const piece = wrap ? `**${selected || "chữ đậm"}**` : text;
    onChange(value.slice(0, start) + piece + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      const pos = start + piece.length;
      el?.setSelectionRange(pos, pos);
    });
  };
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border bg-card focus-within:ring-3 focus-within:ring-ring/30">
      <div className="flex flex-wrap items-center gap-1 border-b bg-muted/40 px-1.5 py-1">
        <Button type="button" variant="ghost" size="xs" className="font-bold" onClick={() => insert("", true)} title="In đậm">
          B
        </Button>
        {inserts.map((b) => (
          <Button key={b.label} type="button" variant="ghost" size="xs" title={b.title} onClick={() => insert(b.text)}>
            {b.label}
          </Button>
        ))}
      </div>
      <textarea
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="min-h-20 resize-y bg-transparent px-3 py-2 text-sm leading-6 outline-none"
      />
    </div>
  );
}

/** Tải audio / ảnh lên MinIO (presigned URL), hiện media đang có và nút bỏ. */
export function MediaField({
  kind,
  value,
  onChange,
  folder,
  grayscale = false,
}: {
  kind: "audio" | "image";
  value: string;
  onChange: (url: string) => void;
  folder: "questions" | "passages";
  /** Ảnh Part 1: hiện đen trắng như học viên thấy */
  grayscale?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "uploading" | "error">("idle");

  const upload = async (file: File) => {
    setState("uploading");
    try {
      const { uploadUrl, objectUrl } = await fetchApi(
        `/content-svc/upload/presigned-url?filename=${encodeURIComponent(file.name)}&contentType=${encodeURIComponent(file.type)}&folder=${folder}`,
      );
      const res = await fetch(uploadUrl, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
      if (!res.ok) throw new Error("upload");
      onChange(objectUrl);
      setState("idle");
    } catch {
      setState("error");
    } finally {
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {value &&
        (kind === "audio" ? (
          <audio controls preload="metadata" src={value} className="h-9 w-full" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className={cn("max-h-48 w-fit rounded-md border object-contain", grayscale && "grayscale")} />
        ))}
      <div className="flex items-center gap-2">
        <input
          ref={input}
          type="file"
          accept={kind === "audio" ? "audio/*" : "image/*"}
          className="hidden"
          onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
        />
        <Button type="button" size="sm" variant="outline" disabled={state === "uploading"} onClick={() => input.current?.click()}>
          {state === "uploading" ? <Loader2 className="animate-spin" /> : <Upload />}
          {value ? "Thay" : "Tải lên"} {kind === "audio" ? "audio" : "ảnh"}
        </Button>
        {value && (
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange("")}>
            <X />
            Bỏ
          </Button>
        )}
        {state === "error" && <span className="text-xs text-destructive">Tải lên không thành công, thử lại.</span>}
      </div>
    </div>
  );
}

/** Đáp án A–D (Part 2: A–C), chọn đúng một đáp án đúng. */
export function ChoicesEditor({
  choices,
  onChange,
  placeholder,
}: {
  choices: DraftChoice[];
  onChange: (c: DraftChoice[]) => void;
  placeholder?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {choices.map((c, i) => (
        <div
          key={c.label}
          className={cn(
            "flex items-center gap-2 rounded-lg border px-2 py-1",
            c.isCorrect && "border-success/60 bg-success/5",
          )}
        >
          <button
            type="button"
            onClick={() => onChange(choices.map((x, j) => ({ ...x, isCorrect: j === i })))}
            aria-label={`Chọn ${c.label} là đáp án đúng`}
            aria-pressed={c.isCorrect}
            className={cn(
              "grid size-6 shrink-0 cursor-pointer place-items-center rounded-full border text-xs font-bold",
              c.isCorrect ? "border-success bg-success text-success-foreground" : "hover:bg-muted",
            )}
          >
            {c.isCorrect ? <Check className="size-3.5" /> : c.label}
          </button>
          <Input
            value={c.content}
            onChange={(e) => onChange(choices.map((x, j) => (j === i ? { ...x, content: e.target.value } : x)))}
            placeholder={placeholder ?? `Đáp án ${c.label}`}
            className="h-8 border-0 bg-transparent shadow-none focus-visible:ring-0"
          />
        </div>
      ))}
      <span className="text-xs text-muted-foreground">Bấm vào chữ cái để đánh dấu đáp án đúng.</span>
    </div>
  );
}

/** Chọn nhiều bằng chip bật / tắt (chủ đề, dạng câu). */
export function ChipSelect({
  options,
  value,
  onChange,
  empty = "Chưa có mục nào",
}: {
  options: { id: number; name: string }[];
  value: number[];
  onChange: (v: number[]) => void;
  empty?: string;
}) {
  if (!options.length) return <span className="text-xs text-muted-foreground">{empty}</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
            className={cn(
              "h-7 cursor-pointer rounded-full border px-2.5 text-xs transition-colors",
              on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
            )}
          >
            {o.name}
          </button>
        );
      })}
    </div>
  );
}
