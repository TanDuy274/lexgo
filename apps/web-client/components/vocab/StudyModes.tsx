"use client";

import { useState, useMemo, useEffect } from "react";
import { RotateCw, Volume2, Check, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { VocabDeck } from "@/lib/vocab-data";
import { apiFetch } from "@/lib/api";

/* ---------- Flashcard ---------- */
export function FlashcardMode({ deck }: { deck: VocabDeck }) {
  const [cards, setCards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    async function fetchDueWords() {
      try {
        const res = await apiFetch("/api/content-svc/vocabulary/due");
        if (res.ok) {
          const data = await res.json();
          if (data && data.length > 0) {
            const mapped = data.map((v: any) => ({
              id: v.id,
              word: v.word,
              meaning: v.meaningVi || "",
              pos: v.partOfSpeech || "N/A",
              phonetic: v.pronunciation || "",
              example: v.exampleSentence || "",
            }));
            setCards(mapped);
          } else {
            setCards(deck.words || []);
          }
        }
      } catch (err) {
        setCards(deck.words || []);
      } finally {
        setLoading(false);
      }
    }
    fetchDueWords();
  }, [deck.words]);

  const w = cards[i];

  if (loading)
    return (
      <div className="p-10 flex flex-col items-center justify-center text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin mb-2" /> Đang tải từ vựng...
      </div>
    );
  if (!w)
    return (
      <div className="p-10 text-center text-muted-foreground">
        Bạn đã học hết các thẻ trong phiên này.
      </div>
    );

  const next = (repeat = false) => {
    setFlipped(false);
    if (repeat) {
      // Move this card to the end so they have to review it again
      setCards((prev) => [...prev, w]);
    }
    setI((v) => v + 1);
  };
  const prev = () => {
    if (i > 0) {
      setFlipped(false);
      setI((v) => v - 1);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Thẻ {i + 1} / {cards.length}
        </span>
        <span>Bấm vào thẻ để lật</span>
      </div>
      <Progress value={((i + 1) / cards.length) * 100} className="h-1.5" />

      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        className={cn(
          "relative flex min-h-[280px] w-full items-center justify-center rounded-3xl border p-8 text-center transition sm:min-h-[340px]",
          "bg-card shadow-(--shadow-card) hover:shadow-lg",
        )}
      >
        {!flipped ? (
          <div className="space-y-3">
            <Badge variant="outline" className="bg-background/60">
              {w.pos}
            </Badge>
            <div className="font-display text-4xl font-bold text-foreground sm:text-5xl">
              {w.word}
            </div>
            <div className="text-sm text-muted-foreground">{w.phonetic}</div>
            <Button
              size="sm"
              variant="ghost"
              className="mt-2 gap-1.5"
              onClick={(e) => {
                e.stopPropagation(); /* logic phát âm */
              }}
            >
              <Volume2 className="h-4 w-4" /> Nghe phát âm
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              Nghĩa
            </div>
            <div className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
              {w.meaning}
            </div>
            <div className="mx-auto max-w-md rounded-xl bg-background/60 p-3 text-sm italic text-muted-foreground">
              “{w.example}”
            </div>
          </div>
        )}
      </button>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {!flipped ? (
          <Button
            onClick={() => setFlipped(true)}
            size="lg"
            className="w-full sm:w-auto min-w-[200px]"
          >
            <RotateCw className="mr-2 h-4 w-4" /> Xem đáp án
          </Button>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 w-full">
            {[
              // Class cố định (Tailwind không sinh được class ghép động như `border-${color}`)
              {
                label: "Quên",
                q: "again",
                cls: "border-destructive text-destructive hover:bg-destructive/10",
                desc: "< 1 phút",
              },
              {
                label: "Khó",
                q: "hard",
                cls: "border-warning text-warning-foreground hover:bg-warning/15",
                desc: "6 phút",
              },
              {
                label: "Tốt",
                q: "good",
                cls: "border-success text-success hover:bg-success/10",
                desc: "10 phút",
              },
              {
                label: "Dễ",
                q: "easy",
                cls: "border-primary text-primary hover:bg-primary/10",
                desc: "4 ngày",
              },
            ].map((btn) => (
              <Button
                key={btn.q}
                variant="outline"
                className={cn("h-auto flex-col py-2", btn.cls)}
                onClick={async () => {
                  try {
                    const { apiFetch } = await import("@/lib/api");
                    await apiFetch("/api/content-svc/vocabulary/evaluate", {
                      method: "POST",
                      body: JSON.stringify({
                        vocabularyId: w.id,
                        quality: btn.q,
                      }),
                    });
                  } catch (e) {
                    console.error("Failed to save progress", e);
                  } finally {
                    const shouldRepeat = btn.q === "again" || btn.q === "hard";
                    next(shouldRepeat);
                  }
                }}
              >
                <span className="font-semibold">{btn.label}</span>
                <span className="text-[10px] opacity-70">{btn.desc}</span>
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Quiz ---------- */
export function QuizMode({ deck }: { deck: VocabDeck }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const w = deck.words[i];

  const options = useMemo(() => {
    if (!w) return [];
    let others = deck.words
      .filter((x) => x.id !== w.id)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3)
      .map((x) => x.meaning);

    const fallback = [
      "tạm biệt",
      "cảm ơn",
      "nhà ga",
      "sân bay",
      "khách sạn",
      "hộ chiếu",
      "chuyến bay",
      "nhà hàng",
      "thời gian",
      "báo cáo",
      "hợp đồng",
      "phỏng vấn",
    ];
    while (others.length < 3) {
      const rand = fallback[Math.floor(Math.random() * fallback.length)];
      if (!others.includes(rand) && rand !== w.meaning) {
        others.push(rand);
      }
    }

    return [w.meaning, ...others].sort(() => Math.random() - 0.5);
  }, [w, deck.words]);

  if (!w) return null;

  const answer = (opt: string) => {
    if (picked) return;
    setPicked(opt);
    if (opt === w.meaning) setScore((s) => s + 1);
  };

  const next = () => {
    setPicked(null);
    setI((v) => (v + 1) % deck.words.length);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Câu {i + 1} / {deck.words.length}
        </span>
        <span>
          Điểm: <span className="font-semibold text-foreground">{score}</span>
        </span>
      </div>
      <Progress value={((i + 1) / deck.words.length) * 100} className="h-1.5" />

      <Card className="border-0 shadow-(--shadow-card)">
        <CardContent className="space-y-5 p-6 sm:p-8">
          <div className="text-center">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              Nghĩa của từ nào?
            </div>
            <div className="mt-2 font-display text-3xl font-bold sm:text-4xl">
              {w.word}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {w.phonetic}
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {options.map((opt) => {
              const isCorrect = opt === w.meaning;
              const isPicked = picked === opt;
              const showState = picked !== null;
              return (
                <button
                  type="button"
                  key={opt}
                  onClick={() => answer(opt)}
                  disabled={showState}
                  className={cn(
                    "flex items-center gap-2 rounded-xl border p-3 text-left text-sm transition",
                    !showState && "hover:border-primary hover:bg-primary/5",
                    showState &&
                      isCorrect &&
                      "border-success bg-success/10 text-success-foreground",
                    showState &&
                      isPicked &&
                      !isCorrect &&
                      "border-destructive bg-destructive/10",
                    showState && !isCorrect && !isPicked && "opacity-60",
                  )}
                >
                  <span className="flex-1">{opt}</span>
                  {showState && isCorrect && (
                    <Check className="h-4 w-4 text-success" />
                  )}
                  {showState && isPicked && !isCorrect && (
                    <X className="h-4 w-4 text-destructive" />
                  )}
                </button>
              );
            })}
          </div>

          {picked && (
            <div className="rounded-xl bg-muted/60 p-3 text-sm">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">
                Ví dụ
              </div>
              <div className="mt-1 italic">“{w.example}”</div>
            </div>
          )}

          <div className="flex justify-end">
            <Button onClick={next} disabled={!picked}>
              Câu tiếp
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ---------- Typing ---------- */
export function TypingMode({ deck }: { deck: VocabDeck }) {
  const [i, setI] = useState(0);
  const [val, setVal] = useState("");
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(0);
  const w = deck.words[i];

  if (!w) return null;

  const correct = val.trim().toLowerCase() === w.word.toLowerCase();

  const submit = () => {
    if (!val || checked) return;
    setChecked(true);
    if (correct) setScore((s) => s + 1);
  };

  const next = () => {
    setChecked(false);
    setVal("");
    setI((v) => (v + 1) % deck.words.length);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Câu {i + 1} / {deck.words.length}
        </span>
        <span>
          Điểm: <span className="font-semibold text-foreground">{score}</span>
        </span>
      </div>
      <Progress value={((i + 1) / deck.words.length) * 100} className="h-1.5" />

      <Card className="border-0 shadow-(--shadow-card)">
        <CardContent className="space-y-5 p-6 sm:p-8">
          <div className="text-center">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              Gõ từ tiếng Anh cho nghĩa
            </div>
            <div className="mt-2 font-display text-2xl font-bold sm:text-3xl">
              {w.meaning}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Loại từ: {w.pos} · {w.word.length} ký tự
            </div>
          </div>

          <div className="space-y-2">
            <Input
              autoFocus
              value={val}
              onChange={(e) => setVal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") checked ? next() : submit();
              }}
              placeholder="Gõ từ ở đây rồi Enter…"
              className={cn(
                "h-12 text-center font-display text-lg",
                checked && correct && "border-success bg-success/5",
                checked && !correct && "border-destructive bg-destructive/5",
              )}
              disabled={checked}
            />
            {checked && (
              <div
                className={cn(
                  "flex items-center justify-center gap-2 text-sm font-medium",
                  correct ? "text-success" : "text-destructive",
                )}
              >
                {correct ? (
                  <>
                    <Check className="h-4 w-4" /> Chính xác!
                  </>
                ) : (
                  <>
                    <X className="h-4 w-4" /> Đáp án đúng:{" "}
                    <span className="font-bold">{w.word}</span>
                  </>
                )}
              </div>
            )}
          </div>

          {checked && (
            <div className="rounded-xl bg-muted/60 p-3 text-sm">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">
                Ví dụ
              </div>
              <div className="mt-1 italic">“{w.example}”</div>
            </div>
          )}

          <div className="flex justify-between">
            <Button variant="ghost" onClick={next}>
              Bỏ qua
            </Button>
            {!checked ? (
              <Button onClick={submit} disabled={!val}>
                Kiểm tra
              </Button>
            ) : (
              <Button onClick={next}>Câu tiếp</Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
