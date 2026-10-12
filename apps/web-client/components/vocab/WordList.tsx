"use client";

import { Pencil, Trash2, Volume2 } from "lucide-react";
import { PhoneticText } from "./PhoneticText";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MASTERY_LABELS, type VocabWord } from "@/lib/vocab-data";
import { audioFor, pronounce } from "./pronounce";
import { WordDetails } from "./WordDetails";

const MASTERY_CLS: Record<string, string> = {
  new: "bg-muted text-muted-foreground",
  learning: "bg-warning/15 text-warning-foreground",
  reviewing: "bg-primary/10 text-primary",
  mastered: "bg-success/15 text-success",
};

/** "Cần ôn" / "Ôn sau 3 ngày" / "Ôn sau 8 phút" */
function nextReviewText(w: VocabWord): string | null {
  const at = w.progress?.nextReviewAt;
  if (!at) return null;
  const ms = new Date(at).getTime() - Date.now();
  if (ms <= 0) return "Cần ôn";
  const min = Math.ceil(ms / 60000);
  if (min < 60) return `Ôn sau ${min} phút`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `Ôn sau ${hours} giờ`;
  return `Ôn sau ${Math.round(hours / 24)} ngày`;
}

export function WordList({
  words,
  canManage,
  onEdit,
  onRemove,
}: {
  words: VocabWord[];
  canManage: boolean;
  onEdit: (w: VocabWord) => void;
  onRemove: (w: VocabWord) => void;
}) {
  if (words.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        Bộ này chưa có từ vựng nào.
      </div>
    );
  }

  return (
    <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
      {words.map((w) => {
        const level = w.progress?.masteryLevel ?? "new";
        const next = nextReviewText(w);
        return (
          <li key={w.id} className="flex items-start gap-3 p-4">
            <Button
              size="icon-sm"
              variant="ghost"
              title="Nghe phát âm"
              onClick={() => pronounce(w.word, audioFor(w))}
              className="mt-0.5 shrink-0 text-muted-foreground"
            >
              <Volume2 className="h-4 w-4" />
            </Button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="font-display text-base font-semibold">{w.word}</span>
                {w.pos && <span className="text-xs text-muted-foreground">{w.pos}</span>}
                <PhoneticText w={w} className="text-xs text-muted-foreground" />
                {w.isPersonal && (
                  <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                    Từ của tôi
                  </Badge>
                )}
              </div>
              <div className="mt-0.5 text-sm">
                {w.meaning || <span className="text-muted-foreground">(chưa có nghĩa)</span>}
              </div>
              {w.example && <div className="mt-1 text-xs italic text-muted-foreground">“{w.example}”</div>}
              {w.exampleVi && <div className="text-xs text-muted-foreground/80">{w.exampleVi}</div>}
              <WordDetails w={w} className="mt-2 items-start [&>div]:justify-start" />
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", MASTERY_CLS[level])}>
                {MASTERY_LABELS[level]}
              </span>
              {next && (
                <span className={cn("text-[11px]", next === "Cần ôn" ? "text-destructive" : "text-muted-foreground")}>
                  {next}
                </span>
              )}
              {(w.isPersonal || canManage) && (
                <div className="flex gap-0.5">
                  {w.isPersonal && (
                    <Button size="icon-xs" variant="ghost" title="Sửa nghĩa / ví dụ" onClick={() => onEdit(w)}>
                      <Pencil />
                    </Button>
                  )}
                  {canManage && (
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
  );
}
