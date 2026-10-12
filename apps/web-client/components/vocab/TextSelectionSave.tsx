"use client";

import { useEffect, useState, useRef } from "react";
import { Bookmark, Check, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { VocabWord } from "@/lib/vocab-data";
import { aiLookupWord, lookupWord, quickSaveWord } from "@/lib/vocab-api";
import { WordLookupCard, type LookupSource } from "./WordLookupCard";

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

/** Kết quả tra từ của lần bôi đen hiện tại */
type Lookup =
  | { status: "loading" }
  | { status: "ready"; word: VocabWord; source: LookupSource; contextMeaning?: string }
  | { status: "error"; message: string };

const POPUP_WIDTH = 384;
const MARGIN = 12;

/**
 * Bôi đen một từ / cụm (≤ 4 từ) trong bài để lưu vào "Sổ tay lưu trữ". Tra từ trong kho chung trước;
 * chưa có thì AI điền sẵn thẻ (nghĩa theo đúng câu đang đọc, phiên âm, cụm từ, đồng / trái nghĩa) để học
 * viên xem rồi tự bấm thêm. AI lỗi / hết hạn mức thì cho tự nhập nghĩa. Chỉ bật ở chế độ luyện / xem lại
 * bài, không bật khi đang thi tính giờ.
 */
export function TextSelectionSave() {
  const [selection, setSelection] = useState<{
    text: string;
    sentence?: string;
    /** Tâm ngang và mép trên / dưới của vùng bôi đen (toạ độ màn hình) */
    x: number;
    top: number;
    bottom: number;
  } | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [lookup, setLookup] = useState<Lookup>({ status: "loading" });
  const [manualMeaning, setManualMeaning] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const popoverRef = useRef<HTMLDivElement>(null);
  // Mỗi lần bôi đen / mở popup tăng 1: kết quả tra của lần cũ về muộn thì bỏ
  const lookupSeq = useRef(0);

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
          lookupSeq.current++;
          setSelection({
            text,
            sentence: sentenceAround(sel, text),
            x: rect.left + rect.width / 2,
            top: rect.top,
            bottom: rect.bottom,
          });
          setIsOpen(false);
          setResult(null);
          setError(null);
          setManualMeaning("");
          setLookup({ status: "loading" });
        } else {
          setSelection(null);
          setIsOpen(false);
        }
      }, 10); // Small delay to allow double-click selection to resolve
    };

    document.addEventListener("mouseup", handleMouseUp);
    return () => document.removeEventListener("mouseup", handleMouseUp);
  }, []);

  /** Kho chung trước; chưa có thì AI điền sẵn. AI trả về dạng gốc (arrives → arrive) có trong kho thì dùng thẻ của kho. */
  const open = async () => {
    if (!selection) return;
    const seq = ++lookupSeq.current;
    const { text, sentence } = selection;
    setIsOpen(true);
    setLookup({ status: "loading" });
    setError(null);

    const stale = () => seq !== lookupSeq.current;
    const inBank = await lookupWord(text);
    if (stale()) return;
    if (inBank) {
      setLookup({ status: "ready", word: inBank, source: "bank" });
      return;
    }

    try {
      const draft = await aiLookupWord(text, sentence);
      if (stale()) return;
      const lemma = draft.word.trim().toLowerCase();
      const lemmaInBank = lemma && lemma !== text.toLowerCase() ? await lookupWord(lemma) : null;
      if (stale()) return;
      setLookup(
        lemmaInBank
          ? { status: "ready", word: lemmaInBank, source: "bank", contextMeaning: draft.meaning }
          : { status: "ready", word: draft, source: "ai" },
      );
    } catch (err) {
      if (!stale()) setLookup({ status: "error", message: (err as Error).message });
    }
  };

  const handleSave = async () => {
    if (!selection || lookup.status === "loading") return;
    setIsSaving(true);
    setError(null);
    try {
      const w = lookup.status === "ready" ? lookup.word : null;
      const res = await quickSaveWord(
        w && lookup.status === "ready" && lookup.source === "bank"
          ? { word: w.word, partOfSpeech: w.pos || undefined, exampleSentence: selection.sentence }
          : w
            ? {
                word: w.word,
                meaningVi: w.meaning,
                meaningEn: w.meaningEn || undefined,
                partOfSpeech: w.pos || undefined,
                pronunciation: w.phonetic || undefined,
                pronunciationVariants: w.phoneticVariants,
                exampleSentence: w.example || selection.sentence,
                exampleTranslation: w.exampleVi || undefined,
                difficulty: w.difficulty || undefined,
                wordFamily: w.family,
                synonyms: w.synonyms,
                antonyms: w.antonyms,
                collocations: w.collocations,
              }
            : {
                // AI không tra được: lưu từ cá nhân với nghĩa học viên tự nhập (có thể để trống)
                word: selection.text,
                meaningVi: manualMeaning.trim() || undefined,
                exampleSentence: selection.sentence,
              },
      );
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

  // Popup mở rộng: ở nửa màn hình có nhiều chỗ hơn, ép trong khung nhìn, cuộn nếu thẻ dài
  const below = isOpen ? selection.top < window.innerHeight / 2 : selection.top < 220;
  const width = Math.min(POPUP_WIDTH, window.innerWidth - MARGIN * 2);
  const left = isOpen
    ? Math.min(Math.max(selection.x, MARGIN + width / 2), window.innerWidth - MARGIN - width / 2)
    : selection.x;
  const maxHeight = Math.min(
    560,
    below ? window.innerHeight - selection.bottom - 10 - MARGIN : selection.top - 10 - MARGIN,
  );

  return (
    <div
      ref={popoverRef}
      className="fixed z-50 flex flex-col items-center shadow-lg animate-in zoom-in-95 duration-200"
      style={{
        left: `${left}px`,
        top: `${below ? selection.bottom + 10 : selection.top - 10}px`,
        transform: below ? "translate(-50%, 0)" : "translate(-50%, -100%)",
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
        <div
          className="flex flex-col rounded-xl border bg-card shadow-2xl"
          style={{ width: `${width}px`, maxHeight: `${maxHeight}px` }}
        >
          {result ? (
            <div className="flex items-center justify-center gap-2 p-5 text-sm font-medium text-success">
              <Check className="h-5 w-5" />
              {result}
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2 px-4 pt-3">
                <div className="font-display text-xl font-semibold text-foreground">
                  {lookup.status === "ready" ? lookup.word.word : selection.text}
                </div>
                <button
                  type="button"
                  onClick={() => setSelection(null)}
                  className="rounded-full bg-muted/50 p-1 text-muted-foreground hover:bg-muted"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-3">
                {lookup.status === "loading" && (
                  <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang tra từ…
                  </div>
                )}
                {lookup.status === "ready" && (
                  <WordLookupCard word={lookup.word} source={lookup.source} contextMeaning={lookup.contextMeaning} />
                )}
                {lookup.status === "error" && (
                  <div className="flex flex-col gap-2">
                    <div className="text-xs text-destructive">{lookup.message}</div>
                    <Input
                      placeholder="Hoặc tự nhập nghĩa (tùy chọn, sửa sau được)…"
                      value={manualMeaning}
                      onChange={(e) => setManualMeaning(e.target.value)}
                      className="h-8 text-xs"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSave();
                      }}
                    />
                    {selection.sentence && (
                      <div className="line-clamp-2 text-[11px] italic text-muted-foreground">
                        “{selection.sentence}”
                      </div>
                    )}
                    <button type="button" onClick={open} className="w-fit text-xs font-semibold text-primary hover:underline">
                      Thử tra lại
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2 border-t px-4 py-3">
                {error && <div className="text-xs text-destructive">{error}</div>}
                <Button
                  size="sm"
                  className="h-9 w-full text-sm"
                  onClick={handleSave}
                  disabled={isSaving || lookup.status === "loading"}
                >
                  {isSaving ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Bookmark className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Lưu vào Sổ tay
                </Button>
              </div>
            </>
          )}
        </div>
      )}
      {/* Down Arrow */}
      {!isOpen && !below && (
        <div className="-mt-1 h-2 w-2 translate-y-0.5 rotate-45 border-r border-b bg-primary" />
      )}
    </div>
  );
}
