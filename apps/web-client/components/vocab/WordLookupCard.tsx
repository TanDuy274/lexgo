"use client";

import { Volume2 } from "lucide-react";
import type { RelatedWord, VocabWord } from "@/lib/vocab-data";
import { cn } from "@/lib/utils";
import { audioFor, pronounce } from "./pronounce";

/** Thẻ từ trong popup bôi đen: từ kho chung (`bank`) hoặc bản nháp AI điền sẵn (`ai`) */
export type LookupSource = "bank" | "ai";

function AudioButton({ label, ipa, onClick }: { label: string; ipa?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
    >
      <Volume2 className="h-3.5 w-3.5" />
      {label}
      {/* Phiên âm của đúng giọng này ngay cạnh nút nghe */}
      {ipa && <span className="ml-0.5 font-normal text-muted-foreground">{ipa}</span>}
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-xs font-semibold text-muted-foreground">{title}</div>
      {children}
    </div>
  );
}

function Chips({ words, tone }: { words: RelatedWord[]; tone: "syn" | "ant" | "plain" }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {words.map((r) => (
        <span
          key={r.word}
          className={cn(
            "rounded-full px-2.5 py-1 text-xs",
            tone === "syn" && "bg-primary/10 text-primary",
            tone === "ant" && "bg-destructive/10 text-destructive",
            tone === "plain" && "bg-muted",
          )}
        >
          <span className="font-semibold">{r.word}</span>
          {r.partOfSpeech && tone === "plain" && <span className="opacity-70"> ({r.partOfSpeech})</span>}
          {r.meaningVi && <span className="opacity-80"> · {r.meaningVi}</span>}
        </span>
      ))}
    </div>
  );
}

export function WordLookupCard({
  word: w,
  source,
  contextMeaning,
}: {
  word: VocabWord;
  source: LookupSource;
  /** Nghĩa trong câu đang đọc (AI), khi thẻ lấy từ kho nhưng khác dạng với chữ bôi đen */
  contextMeaning?: string;
}) {
  const hasBankAudio = Object.keys(w.audioVariants).length > 0 || !!w.audioUrl;
  const meaning = contextMeaning || w.meaning;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span
          className={cn(
            "w-fit rounded-full px-2 py-0.5 text-[11px] font-semibold",
            source === "bank" ? "bg-primary/10 text-primary" : "bg-amber-100 text-amber-800",
          )}
        >
          {source === "bank" ? "Từ vựng trong kho Lexgo" : "AI gợi ý · chưa có trong kho"}
        </span>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {hasBankAudio ? (
            <>
              {(Object.keys(w.audioVariants).length ? ["us", "uk"] : [""])
                .filter((a) => !a || w.audioVariants[a])
                .map((a) => (
                  <AudioButton
                    key={a || "main"}
                    label={a ? a.toUpperCase() : "Nghe"}
                    ipa={a ? w.phoneticVariants[a] : undefined}
                    onClick={() => pronounce(w.word, audioFor(w, a || undefined), a || undefined)}
                  />
                ))}
            </>
          ) : (
            <>
              <AudioButton label="US" ipa={w.phoneticVariants.us} onClick={() => pronounce(w.word, null, "us")} />
              <AudioButton label="UK" ipa={w.phoneticVariants.uk} onClick={() => pronounce(w.word, null, "uk")} />
            </>
          )}
          {/* Chỉ khi chưa có phiên âm theo giọng mới hiện phiên âm chung (đã hiện cạnh từng nút nghe) */}
          {!w.phoneticVariants.us && !w.phoneticVariants.uk && w.phonetic && (
            <span className="text-xs text-muted-foreground">{w.phonetic}</span>
          )}
        </div>
      </div>

      <div className="rounded-xl border bg-muted/40 p-3">
        <div className="text-xs font-semibold text-primary">
          {contextMeaning || source === "ai" ? "Nghĩa trong câu này" : "Nghĩa"}
          {w.pos && <span className="font-normal"> · {w.pos}</span>}
        </div>
        <div className="mt-1 text-base font-semibold text-foreground">{meaning || "—"}</div>
        {w.meaningEn && <div className="mt-0.5 text-xs text-muted-foreground">{w.meaningEn}</div>}
      </div>

      {w.example && (
        <div className="text-xs">
          <div className="italic text-foreground/80">“{w.example}”</div>
          {w.exampleVi && <div className="mt-0.5 text-muted-foreground">{w.exampleVi}</div>}
        </div>
      )}

      {w.collocations.length > 0 && (
        <Section title="Cụm từ">
          <ul className="flex flex-col gap-0.5 text-sm">
            {w.collocations.map((c) => (
              <li key={c.phrase}>
                <span className="font-semibold">{c.phrase}</span>
                {c.meaningVi && <span className="text-muted-foreground"> – {c.meaningVi}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {w.family.length > 0 && (
        <Section title="Họ từ">
          <Chips words={w.family} tone="plain" />
        </Section>
      )}
      {w.synonyms.length > 0 && (
        <Section title="Đồng nghĩa">
          <Chips words={w.synonyms} tone="syn" />
        </Section>
      )}
      {w.antonyms.length > 0 && (
        <Section title="Trái nghĩa">
          <Chips words={w.antonyms} tone="ant" />
        </Section>
      )}
    </div>
  );
}
