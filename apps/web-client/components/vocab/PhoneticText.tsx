import type { VocabWord } from "@/lib/vocab-data";
import { cn } from "@/lib/utils";

const ACCENT_LABEL = { us: "US", uk: "UK" } as const;

/** Từ này có phiên âm riêng cho cả hai giọng và hai phiên âm khác nhau không */
export function hasDistinctAccentIpa(w: Pick<VocabWord, "phoneticVariants">) {
  const { us, uk } = w.phoneticVariants ?? {};
  return !!us && !!uk && us !== uk;
}

/**
 * Phiên âm của từ: có phiên âm theo giọng thì hiện "US /…/ · UK /…/" (hai giọng giống nhau thì chỉ một phiên âm,
 * không nhãn); chưa có thì dùng phiên âm chung cũ.
 */
export function PhoneticText({
  w,
  className,
}: {
  w: Pick<VocabWord, "phonetic" | "phoneticVariants">;
  className?: string;
}) {
  const v = w.phoneticVariants ?? {};
  const accents = (["us", "uk"] as const).filter((a) => v[a]);
  if (accents.length === 0)
    return w.phonetic ? <span className={className}>{w.phonetic}</span> : null;
  if (accents.length === 1 || v.us === v.uk)
    return <span className={className}>{v[accents[0]]}</span>;
  return (
    <span
      className={cn("inline-flex flex-wrap items-baseline gap-x-3", className)}
    >
      {accents.map((a) => (
        <span key={a}>
          <span className="mr-1 text-[0.85em] font-semibold opacity-70">
            {ACCENT_LABEL[a]}
          </span>
          {v[a]}
        </span>
      ))}
    </span>
  );
}
