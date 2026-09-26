import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * - idle / selected: đang làm bài (bấm được).
 * - correct / wrong / neutral: xem lại sau khi nộp (chỉ hiển thị).
 */
export type ChoiceState = "idle" | "selected" | "correct" | "wrong" | "neutral";

const NOTE: Partial<Record<ChoiceState, string>> = {
  correct: "Đáp án đúng",
  wrong: "Bạn chọn",
};

/** Một dòng đáp án A/B/C/D, cao tối thiểu 56px, mỗi đáp án một hàng như đề thật. */
export function ChoiceRow({
  label,
  children,
  state = "idle",
  onSelect,
  note,
}: {
  label: string;
  children?: ReactNode;
  state?: ChoiceState;
  onSelect?: () => void;
  /** Ghi đè nhãn bên phải (mặc định theo state). */
  note?: string;
}) {
  const interactive = state === "idle" || state === "selected";
  const rowClass = cn(
    "flex min-h-14 w-full items-center gap-4 rounded-lg px-4 py-2 text-left text-base text-foreground",
    state === "idle" && "border border-border bg-card hover:bg-muted",
    state === "neutral" && "border border-border bg-card",
    state === "selected" &&
      "border-2 border-primary bg-[color-mix(in_oklch,var(--primary)_6%,var(--card))]",
    state === "correct" &&
      "border-2 border-success bg-[color-mix(in_oklch,var(--success)_10%,var(--card))]",
    state === "wrong" &&
      "border-2 border-destructive bg-[color-mix(in_oklch,var(--destructive)_8%,var(--card))]",
    interactive &&
      "cursor-pointer transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
  );
  const keyClass = cn(
    "grid size-8 shrink-0 place-items-center rounded-lg text-sm font-bold",
    state === "selected" && "bg-primary text-primary-foreground",
    (state === "idle" || state === "neutral") && "bg-muted text-foreground",
    state === "correct" && "border-2 border-success bg-card",
    state === "wrong" && "border-2 border-destructive bg-card",
  );
  const noteText = note ?? NOTE[state];

  const inner = (
    <>
      <span className={keyClass}>{label}</span>
      <span className="min-w-0 flex-1">{children}</span>
      {noteText && (
        <span className="text-xs font-bold text-muted-foreground">{noteText}</span>
      )}
    </>
  );

  if (!interactive) return <div className={rowClass}>{inner}</div>;
  return (
    <button
      type="button"
      className={rowClass}
      aria-pressed={state === "selected"}
      onClick={onSelect}
    >
      {inner}
    </button>
  );
}
