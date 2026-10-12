"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Pencil,
  Shuffle,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MASTERY_LABELS, type VocabWord } from "@/lib/vocab-data";
import { ExampleBox, SpeakButton, pairedIpa, shuffle } from "./StudyModes";
import { audioFor, pronounce } from "./pronounce";
import { PhoneticText } from "./PhoneticText";
import { WordDetails, hasWordDetails } from "./WordDetails";
import { MASTERY_CLS, WordListPanel } from "./WordListPanel";

/**
 * Tab "Xem từ": lướt từng từ của bộ như flashcard (mặt trước: từ + phiên âm + nghe; bấm để lật xem nghĩa, ví dụ,
 * từ liên quan), bên dưới là danh sách đầy đủ các từ của bộ. Chỉ để xem: không chấm điểm, không đổi lịch ôn (việc đó của tab "Học"). `onEdit` / `onRemove`
 * chỉ truyền cho bộ cá nhân của chính học viên; bộ hệ thống chỉ chỉnh được từ trang admin nên không có nút nào.
 */
export function WordBrowser({
  words,
  onEdit,
  onRemove,
}: {
  words: VocabWord[];
  onEdit?: (w: VocabWord) => void;
  onRemove?: (w: VocabWord) => void;
}) {
  // Thứ tự đã trộn (id từ); null = theo thứ tự của bộ. Lưu id để từ vừa sửa / xóa vẫn khớp dữ liệu mới
  const [shuffleIds, setShuffleIds] = useState<string[] | null>(null);
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [details, setDetails] = useState(false);

  const order = useMemo(() => {
    if (!shuffleIds) return words;
    const byId = new Map(words.map((x) => [x.id, x]));
    return shuffleIds.flatMap((id) => byId.get(id) ?? []);
  }, [words, shuffleIds]);
  const idx = Math.min(i, Math.max(order.length - 1, 0));
  const w = order[idx];
  const cardRef = useRef<HTMLDivElement>(null);

  /** Bấm một hàng trong danh sách: thẻ chuyển sang từ đó và cuộn lên cho học viên thấy */
  const selectWord = (target: VocabWord) => {
    const j = order.findIndex((x) => x.id === target.id);
    if (j < 0) return;
    setI(j);
    setFlipped(false);
    setDetails(false);
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  // Lật thẻ gập "Xem chi tiết" lại: chi tiết của mặt này không đi theo sang mặt kia
  const flip = useCallback(() => {
    setFlipped((f) => !f);
    setDetails(false);
  }, []);

  // Tự đọc từ một lần khi thẻ mới hiện ra (chuyển từ / trộn); lật thẻ không đọc lại
  useEffect(() => {
    if (w) pronounce(w.word, audioFor(w));
  }, [idx, w?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = useCallback(
    (delta: number) => {
      if (order.length === 0) return;
      setI((idx + delta + order.length) % order.length);
      setFlipped(false);
      setDetails(false);
    },
    [idx, order.length],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        !w ||
        (e.target as HTMLElement)?.closest("input, textarea, [role=dialog]")
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        flip();
      } else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [w, go, flip]);

  if (!w) {
    return (
      <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        Bộ này chưa có từ vựng nào.
      </div>
    );
  }

  const level = w.progress?.masteryLevel ?? "new";
  const paired = pairedIpa(w);

  return (
    <div className="space-y-10">
      <div ref={cardRef} className="mx-auto max-w-3xl space-y-4 scroll-mt-24">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span className="tabular-nums">
            {idx + 1} / {order.length}
          </span>
          <Button
            type="button"
            variant={shuffleIds ? "secondary" : "ghost"}
            size="sm"
            className="gap-1.5"
            title={
              shuffleIds
                ? "Đang xem ngẫu nhiên, bấm để xáo lại"
                : "Xem ngẫu nhiên"
            }
            onClick={() => {
              setShuffleIds(shuffle(words).map((x) => x.id));
              setI(0);
              setFlipped(false);
              setDetails(false);
            }}
          >
            <Shuffle className="h-4 w-4" /> Trộn
          </Button>
          {shuffleIds && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setShuffleIds(null);
                setI(0);
                setFlipped(false);
                setDetails(false);
              }}
            >
              Theo thứ tự
            </Button>
          )}
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={flip}
          className="relative flex min-h-96 w-full cursor-pointer items-center justify-center rounded-3xl border bg-card p-8 text-center shadow-(--shadow-card) transition hover:shadow-lg"
        >
          <div className="absolute left-4 top-4">
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-medium",
                MASTERY_CLS[level],
              )}
            >
              {MASTERY_LABELS[level]}
            </span>
          </div>
          {(onEdit || onRemove) && (
            <div
              className="absolute right-3 top-3 flex gap-0.5"
              onClick={(e) => e.stopPropagation()}
            >
              {onEdit && w.isPersonal && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  title="Sửa nghĩa / ví dụ"
                  onClick={() => onEdit(w)}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
              )}
              {onRemove && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  title="Xóa khỏi bộ"
                  className="hover:text-destructive"
                  onClick={() => onRemove(w)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          )}

          {!flipped ? (
            <div className="space-y-4">
              <div className="font-display text-4xl font-bold text-foreground sm:text-5xl">
                {w.word}
                {w.pos && (
                  <span className="ml-2 align-baseline text-xl font-medium text-muted-foreground">
                    ({w.pos})
                  </span>
                )}
              </div>
              {/* Mỹ / Anh đọc khác nhau: phiên âm nằm dưới đúng nút nghe của giọng đó; ngược lại một dòng phiên âm chung */}
              {!paired && (
                <PhoneticText
                  w={w}
                  className="block text-base text-muted-foreground"
                />
              )}
              <SpeakButton w={w} showIpa={paired} className="mt-1" />
              <p className="pt-6 text-sm text-muted-foreground/70">
                Nhấn để xem nghĩa
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="font-display text-lg font-semibold text-muted-foreground">
                {w.word}
              </div>
              <div className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
                {w.meaning || (
                  <span className="text-muted-foreground">(chưa có nghĩa)</span>
                )}
              </div>
              {w.meaningEn && (
                <div className="text-sm text-muted-foreground">
                  {w.meaningEn}
                </div>
              )}
              {w.example && (
                <div className="mx-auto max-w-md">
                  <ExampleBox text={w.example} vi={w.exampleVi} />
                </div>
              )}
              {hasWordDetails(w) && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex flex-col items-center gap-2"
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-full"
                    onClick={() => setDetails((d) => !d)}
                  >
                    {details ? "Ẩn chi tiết" : "Xem chi tiết"}
                  </Button>
                  {details && <WordDetails w={w} className="max-w-lg" />}
                </div>
              )}
              <SpeakButton w={w} />
            </div>
          )}
        </div>

        <div className="flex items-center justify-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="gap-1.5"
            onClick={() => go(-1)}
          >
            <ChevronLeft className="h-4 w-4" /> Từ trước
          </Button>
          <Button
            type="button"
            size="lg"
            className="gap-1.5"
            onClick={() => go(1)}
          >
            Từ tiếp <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <p className="hidden text-center text-[11px] text-muted-foreground sm:block">
          Space: lật thẻ · ← →: chuyển từ
        </p>
      </div>

      <WordListPanel
        words={words}
        onSelect={selectWord}
        onEdit={onEdit}
        onRemove={onRemove}
      />
    </div>
  );
}
