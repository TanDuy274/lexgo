"use client";

import type { RelatedWord, VocabWord } from "@/lib/vocab-data";
import { cn } from "@/lib/utils";

/** Có gì để hiện trong phần "chi tiết" của thẻ từ không */
export const hasWordDetails = (w: VocabWord) =>
  w.family.length + w.synonyms.length + w.antonyms.length + w.collocations.length > 0;

function Chips({ label, words, tone }: { label: string; words: RelatedWord[]; tone: "plain" | "syn" | "ant" }) {
  if (!words.length) return null;
  return (
    <div className="flex flex-wrap items-baseline justify-center gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      {words.map((r) => (
        <span
          key={r.word}
          className={cn(
            "rounded-full px-2.5 py-0.5 text-sm",
            tone === "plain" && "bg-muted",
            tone === "syn" && "bg-primary/10 text-primary",
            tone === "ant" && "bg-destructive/10 text-destructive",
          )}
        >
          {r.word}
          {tone === "plain" && r.partOfSpeech && <span className="opacity-70"> ({r.partOfSpeech})</span>}
          {r.meaningVi && <span className="opacity-80"> {tone === "plain" ? r.meaningVi : `(${r.meaningVi})`}</span>}
        </span>
      ))}
    </div>
  );
}

/** Họ từ · đồng nghĩa · trái nghĩa · cụm từ (như thẻ từ của các app luyện TOEIC) */
export function WordDetails({ w, className }: { w: VocabWord; className?: string }) {
  if (!hasWordDetails(w)) return null;
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Chips label="Họ từ" words={w.family} tone="plain" />
      <Chips label="Đồng nghĩa" words={w.synonyms} tone="syn" />
      <Chips label="Trái nghĩa" words={w.antonyms} tone="ant" />
      {w.collocations.length > 0 && (
        <div className="flex flex-wrap items-baseline justify-center gap-1.5">
          <span className="text-xs text-muted-foreground">Cụm từ</span>
          {w.collocations.map((c) => (
            <span key={c.phrase} className="rounded-full border px-2.5 py-0.5 text-sm">
              {c.phrase}
              {c.meaningVi && <span className="text-muted-foreground"> · {c.meaningVi}</span>}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
