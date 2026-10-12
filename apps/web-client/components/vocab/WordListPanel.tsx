"use client";

import { Pencil, Trash2, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  MASTERY_LABELS,
  type RelatedWord,
  type VocabWord,
} from "@/lib/vocab-data";
import { ACCENTS, audioFor, pronounce } from "./pronounce";
import { PhoneticText } from "./PhoneticText";

export const MASTERY_CLS: Record<string, string> = {
  new: "bg-muted text-muted-foreground",
  learning: "bg-warning/15 text-warning-foreground",
  reviewing: "bg-primary/10 text-primary",
  mastered: "bg-success/15 text-success",
};

const relatedText = (r: RelatedWord) =>
  [r.word, r.partOfSpeech && `(${r.partOfSpeech})`, r.meaningVi]
    .filter(Boolean)
    .join(" ");

function Chips({
  label,
  words,
  tone,
}: {
  label: string;
  words: RelatedWord[];
  tone: "syn" | "ant";
}) {
  if (!words.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-sm text-muted-foreground">{label}</span>
      {words.map((r) => (
        <span
          key={r.word}
          className={cn(
            "rounded-full px-2.5 py-0.5 text-sm",
            tone === "syn"
              ? "bg-primary/10 text-primary"
              : "bg-destructive/10 text-destructive",
          )}
        >
          {r.word}
          {r.meaningVi && <span className="opacity-80"> ({r.meaningVi})</span>}
        </span>
      ))}
    </div>
  );
}

/** Nút nghe của từng giọng (Mỹ / Anh); từ chỉ có một audio thì một nút */
function ListenButtons({ w }: { w: VocabWord }) {
  const accents = Object.keys(ACCENTS).filter((a) => w.audioVariants[a]);
  if (accents.length < 2)
    return (
      <Button
        size="icon-sm"
        variant="ghost"
        title="Nghe phát âm"
        onClick={() => pronounce(w.word, audioFor(w))}
      >
        <Volume2 className="h-4 w-4 text-primary" />
      </Button>
    );
  return (
    <div className="flex gap-1">
      {accents.map((a) => (
        <Button
          key={a}
          size="xs"
          variant="ghost"
          title={`Nghe giọng ${ACCENTS[a].label}`}
          className="gap-1 text-primary"
          onClick={() => pronounce(w.word, w.audioVariants[a], a)}
        >
          <Volume2 className="h-3.5 w-3.5" /> {a.toUpperCase()}
        </Button>
      ))}
    </div>
  );
}

/**
 * Danh sách đầy đủ các từ của bộ (đặt dưới flashcard ở tab "Xem từ"): từ + phiên âm, nghĩa, ví dụ, cụm từ, đồng / trái
 * nghĩa, họ từ. Bấm một hàng thì thẻ phía trên chuyển sang từ đó. `onEdit` / `onRemove` chỉ truyền cho bộ cá nhân.
 */
export function WordListPanel({
  words,
  onSelect,
  onEdit,
  onRemove,
}: {
  words: VocabWord[];
  onSelect: (w: VocabWord) => void;
  onEdit?: (w: VocabWord) => void;
  onRemove?: (w: VocabWord) => void;
}) {
  return (
    <section className="space-y-3">
      <h3 className="font-display text-base font-bold">
        Danh sách từ{" "}
        <span className="font-normal text-muted-foreground">
          ({words.length})
        </span>
      </h3>
      <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
        {words.map((w) => {
          const level = w.progress?.masteryLevel ?? "new";
          return (
            <li
              key={w.id}
              onClick={() => onSelect(w)}
              className={cn(
                "grid cursor-pointer gap-x-6 gap-y-2 p-5 transition-colors hover:bg-muted/40 md:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_auto]",
              )}
            >
              <div className="min-w-0">
                <div className="font-display text-xl font-bold">
                  {w.word}
                  {w.pos && (
                    <span className="ml-1.5 text-base font-medium text-muted-foreground">
                      ({w.pos})
                    </span>
                  )}
                </div>
                <PhoneticText
                  w={w}
                  className="mt-1 flex flex-col gap-0.5 text-sm text-muted-foreground"
                />
              </div>

              <div className="min-w-0 space-y-2 md:border-l md:pl-6">
                <div className="font-display text-lg font-semibold">
                  {w.meaning || (
                    <span className="text-muted-foreground">
                      (chưa có nghĩa)
                    </span>
                  )}
                </div>
                {w.example && (
                  <div className="text-sm">
                    <div className="italic text-foreground/80">{w.example}</div>
                    {w.exampleVi && (
                      <div className="text-muted-foreground">{w.exampleVi}</div>
                    )}
                  </div>
                )}
                {w.collocations.length > 0 && (
                  <ul className="space-y-0.5 text-sm">
                    {w.collocations.map((c) => (
                      <li key={c.phrase} className="flex items-baseline gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 self-start rounded-full bg-primary/60" />
                        <span>
                          <span className="font-semibold">{c.phrase}</span>
                          {c.meaningVi && (
                            <span className="text-muted-foreground">
                              {" "}
                              — {c.meaningVi}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <Chips label="Đồng nghĩa" words={w.synonyms} tone="syn" />
                <Chips label="Trái nghĩa" words={w.antonyms} tone="ant" />
                {w.family.length > 0 && (
                  <div className="text-sm text-muted-foreground">
                    <span className="mr-1 text-xs">Họ từ:</span>
                    {w.family.map(relatedText).join(" · ")}
                  </div>
                )}
              </div>

              <div
                className="flex items-start gap-3 md:flex-col md:items-end"
                onClick={(e) => e.stopPropagation()}
              >
                <ListenButtons w={w} />
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-medium",
                    MASTERY_CLS[level],
                  )}
                >
                  {MASTERY_LABELS[level]}
                </span>
                {(onEdit || onRemove) && (
                  <div className="flex gap-0.5">
                    {onEdit && w.isPersonal && (
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        title="Sửa nghĩa / ví dụ"
                        onClick={() => onEdit(w)}
                      >
                        <Pencil />
                      </Button>
                    )}
                    {onRemove && (
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        title="Xóa khỏi bộ"
                        className="hover:text-destructive"
                        onClick={() => onRemove(w)}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
