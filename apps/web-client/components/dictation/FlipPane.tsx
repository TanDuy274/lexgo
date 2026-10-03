"use client";

import { cn } from "@/lib/utils";
import type { Token } from "./words";

/**
 * Nghe check: từ bị che hiện thành ô úp như flashcard; bấm từng ô (hoặc nút "Lật từ") để lật.
 * Nghe xong tự đoán trong đầu rồi lật ra kiểm tra.
 */
export function FlipPane({
  tokens,
  hidden,
  flipped,
  onFlip,
}: {
  tokens: Token[];
  hidden: Set<number>;
  flipped: Set<number>;
  onFlip: (idx: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-y-3 font-mono text-lg leading-relaxed sm:text-xl">
      {tokens.map((t, i) => {
        const space = i > 0 && !t.attach ? "ml-2.5" : "";
        if (!hidden.has(i)) {
          return (
            <span key={i} className={cn("py-1", space)}>
              {t.text}
            </span>
          );
        }
        const open = flipped.has(i);
        return (
          <button
            key={i}
            type="button"
            onClick={() => onFlip(i)}
            disabled={open}
            aria-label={open ? t.text : "Lật từ này"}
            style={{ minWidth: `${t.text.length + 1.5}ch` }}
            className={cn(
              space,
              "rounded-lg px-2 py-1 text-center transition-all duration-300 [transform-style:preserve-3d]",
              open
                ? "bg-success/15 text-success [transform:rotateX(360deg)]"
                : "cursor-pointer bg-muted-foreground/15 text-transparent hover:bg-primary/15",
            )}
          >
            {open ? t.text : " ".repeat(t.text.length)}
          </button>
        );
      })}
    </div>
  );
}
