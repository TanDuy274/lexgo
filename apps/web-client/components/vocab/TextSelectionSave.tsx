"use client";

import { useEffect, useState, useRef } from "react";
import { Bookmark, Check, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { VocabWord } from "@/lib/vocab-data";
import { lookupWord, quickSaveWord } from "@/lib/vocab-api";

/** Bỏ dấu câu / ngoặc ở hai đầu vùng bôi đen: "contract," → "contract" */
const cleanSelection = (t: string) =>
  t.replace(/\s+/g, " ").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/** Câu chứa từ được bôi đen (làm câu ví dụ khi lưu) */
function sentenceAround(sel: Selection, text: string): string | undefined {
  const block = sel.anchorNode?.parentElement?.closest("p, li, div");
  const full = block?.textContent?.replace(/\s+/g, " ").trim();
  if (!full) return undefined;
  // Không tách câu sau tước hiệu / viết tắt thường gặp (Ms. Jenkins, Co. Ltd.)
  const sentence = full
    .split(/(?<!\b(?:Mr|Ms|Mrs|Dr|St|Inc|Co|Ltd|Corp|No|vs|e\.g|i\.e)\.)(?<=[.!?])\s+/)
    .find((s) => s.toLowerCase().includes(text.toLowerCase()));
  return sentence && sentence.length <= 300 ? sentence : undefined;
}

/**
 * Bôi đen một từ / cụm (≤ 4 từ) trong bài để lưu vào "Sổ tay lưu trữ". Từ có trong kho thì dùng nghĩa
 * của kho; chưa có thì học viên tự nhập nghĩa (từ cá nhân). Chỉ bật ở chế độ luyện / xem lại bài,
 * không bật khi đang thi tính giờ.
 */
export function TextSelectionSave() {
  const [selection, setSelection] = useState<{
    text: string;
    sentence?: string;
    x: number;
    y: number;
    /** Từ nằm sát mép trên màn hình thì hiện popover bên dưới */
    below: boolean;
  } | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [meaning, setMeaning] = useState("");
  const [bankWord, setBankWord] = useState<VocabWord | null | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleMouseUp = (e: MouseEvent) => {
      // Don't close if clicking inside the popover
      if (popoverRef.current?.contains(e.target as Node)) {
        return;
      }

      setTimeout(() => {
        const sel = window.getSelection();
        const text = cleanSelection(sel?.toString() ?? "");

        if (sel && text.length > 1 && text.length <= 50 && text.split(" ").length <= 4) {
          const rect = sel.getRangeAt(0).getBoundingClientRect();
          const below = rect.top < 220;
          setSelection({
            text,
            sentence: sentenceAround(sel, text),
            x: rect.left + rect.width / 2,
            y: below ? rect.bottom + 10 : rect.top - 10,
            below,
          });
          setIsOpen(false);
          setResult(null);
          setError(null);
          setMeaning("");
          setBankWord(undefined);
        } else {
          setSelection(null);
          setIsOpen(false);
        }
      }, 10); // Small delay to allow double-click selection to resolve
    };

    document.addEventListener("mouseup", handleMouseUp);
    return () => document.removeEventListener("mouseup", handleMouseUp);
  }, []);

  const open = () => {
    if (!selection) return;
    setIsOpen(true);
    lookupWord(selection.text).then((w) => {
      setBankWord(w);
      if (w?.meaning) setMeaning(w.meaning);
    });
  };

  const handleSave = async () => {
    if (!selection) return;
    setIsSaving(true);
    setError(null);
    try {
      const res = await quickSaveWord({
        word: selection.text,
        meaningVi: bankWord ? undefined : meaning.trim() || undefined,
        exampleSentence: selection.sentence,
      });
      setResult(res.alreadySaved ? "Từ này đã có trong sổ tay" : "Đã lưu vào Sổ tay lưu trữ");
      setTimeout(() => {
        setSelection(null);
        setIsOpen(false);
      }, 1500);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsSaving(false);
    }
  };

  if (!selection) return null;

  return (
    <div
      ref={popoverRef}
      className="fixed z-50 flex flex-col items-center shadow-lg animate-in zoom-in-95 duration-200"
      style={{
        left: `${selection.x}px`,
        top: `${selection.y}px`,
        transform: selection.below ? "translate(-50%, 0)" : "translate(-50%, -100%)",
      }}
    >
      {!isOpen ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            open();
          }}
          className="group flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-xl transition-transform hover:scale-105"
        >
          <Bookmark className="h-3.5 w-3.5" />
          <span>Lưu “{selection.text}”</span>
        </button>
      ) : (
        <div className="flex w-72 flex-col gap-3 rounded-xl border bg-card p-3 shadow-2xl">
          {result ? (
            <div className="flex items-center justify-center gap-2 py-2 text-sm font-medium text-success">
              <Check className="h-5 w-5" />
              {result}
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs uppercase tracking-wider text-muted-foreground">Từ vựng</div>
                  <div className="font-display font-semibold text-foreground">
                    {selection.text}
                    {bankWord?.pos && (
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">{bankWord.pos}</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelection(null)}
                  className="rounded-full bg-muted/50 p-1 text-muted-foreground hover:bg-muted"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {bankWord === undefined ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang tra từ…
                </div>
              ) : bankWord ? (
                <div className="rounded-lg bg-muted/60 p-2 text-sm">{bankWord.meaning}</div>
              ) : (
                <Input
                  placeholder="Nhập nghĩa (tùy chọn, sửa sau được)…"
                  value={meaning}
                  onChange={(e) => setMeaning(e.target.value)}
                  className="h-8 text-xs"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSave();
                  }}
                />
              )}
              {selection.sentence && (
                <div className="line-clamp-2 text-[11px] italic text-muted-foreground">“{selection.sentence}”</div>
              )}
              {error && <div className="text-xs text-destructive">{error}</div>}
              <Button
                size="sm"
                className="h-8 w-full text-xs"
                onClick={handleSave}
                disabled={isSaving || bankWord === undefined}
              >
                {isSaving ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Bookmark className="mr-1.5 h-3.5 w-3.5" />
                )}
                Lưu vào Sổ tay
              </Button>
            </>
          )}
        </div>
      )}
      {/* Down Arrow */}
      {!isOpen && !selection.below && (
        <div className="-mt-1 h-2 w-2 translate-y-0.5 rotate-45 border-r border-b bg-primary" />
      )}
    </div>
  );
}
