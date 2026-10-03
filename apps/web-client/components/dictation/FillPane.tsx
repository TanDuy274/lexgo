"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { normalize, type Token } from "./words";

/**
 * Nghe chép: câu với các ô trống cần điền. Điền đúng thì ô khoá lại và con trỏ nhảy sang ô kế tiếp;
 * gõ sai ký tự nào thì ô đỏ ngay. `revealed` (nút con mắt) hiện sẵn đáp án mà không xoá chữ đã gõ.
 * Enter: nghe lại câu (đã điền xong thì sang câu tiếp). Backspace ở ô trống: lùi về ô trước.
 */
export function FillPane({
  tokens,
  hidden,
  values,
  revealed,
  onChange,
  onEnter,
}: {
  tokens: Token[];
  hidden: Set<number>;
  values: Record<number, string>;
  revealed: boolean;
  onChange: (idx: number, value: string) => void;
  onEnter: () => void;
}) {
  const refs = useRef<Record<number, HTMLInputElement | null>>({});
  const blanks = tokens.map((_, i) => i).filter((i) => hidden.has(i));
  const isRight = (i: number) => normalize(values[i] ?? "") === normalize(tokens[i].text);

  // Mở câu: đặt con trỏ vào ô đầu tiên chưa đúng
  useEffect(() => {
    const first = blanks.find((i) => !isRight(i));
    if (first !== undefined && !revealed) refs.current[first]?.focus();
    // chỉ khi mở câu (component được gắn key theo câu + mức)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const focusFrom = (i: number, dir: 1 | -1) => {
    const order = dir === 1 ? blanks.filter((b) => b > i) : blanks.filter((b) => b < i).reverse();
    const next = order.find((b) => !isRight(b));
    if (next !== undefined) refs.current[next]?.focus();
  };

  return (
    <div className="flex flex-wrap items-end gap-y-3 font-mono text-lg leading-relaxed sm:text-xl">
      {tokens.map((t, i) => {
        const space = i > 0 && !t.attach ? "ml-2.5" : "";
        if (!hidden.has(i)) {
          return (
            <span key={i} className={cn("pb-1", space)}>
              {t.text}
            </span>
          );
        }
        const value = values[i] ?? "";
        const right = isRight(i);
        const shown = revealed && !right;
        const wrongSoFar = !right && value !== "" && !normalize(t.text).startsWith(normalize(value));
        return (
          <input
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            value={shown ? t.text : value}
            readOnly={right || shown}
            aria-label={`Ô trống ${blanks.indexOf(i) + 1}`}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder={"•".repeat(t.text.length)}
            style={{ width: `${t.text.length + 1.5}ch` }}
            onChange={(e) => {
              const v = e.target.value;
              onChange(i, v);
              if (normalize(v) === normalize(t.text)) focusFrom(i, 1);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onEnter();
              } else if (e.key === "Backspace" && value === "") {
                e.preventDefault();
                focusFrom(i, -1);
              }
            }}
            className={cn(
              space,
              "rounded-t-md border-b-2 bg-transparent px-1 pb-1 text-center outline-none transition-colors",
              "placeholder:tracking-widest placeholder:text-muted-foreground/50",
              right
                ? "border-success bg-success/10 text-success"
                : shown
                  ? "border-warning bg-warning/15 text-foreground"
                  : wrongSoFar
                    ? "border-destructive bg-destructive/5 text-destructive"
                    : "border-primary/40 focus:border-primary focus:bg-primary/5",
            )}
          />
        );
      })}
    </div>
  );
}
