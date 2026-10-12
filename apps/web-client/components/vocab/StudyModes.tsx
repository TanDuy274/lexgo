"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import {
  RotateCw,
  CheckCircle2,
  Volume2,
  Check,
  X,
  Loader2,
  PartyPopper,
  RefreshCcw,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { SrsQuality, VocabWord } from "@/lib/vocab-data";
import { evaluateWord, searchVocabulary } from "@/lib/vocab-api";
import { ACCENTS, audioFor, pronounce, setPreferredAccent } from "./pronounce";
import { WordDetails, hasWordDetails } from "./WordDetails";
import { PhoneticText, hasDistinctAccentIpa } from "./PhoneticText";

export function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Ghi tiến độ không chặn màn học (ghi xong mới gọi `then`); lỗi chỉ báo nhẹ */
function record(
  id: string,
  quality: SrsQuality,
  mode: "flashcard" | "quiz" | "typing",
  then?: () => void,
) {
  evaluateWord(id, quality, mode)
    .then(() => then?.())
    .catch(() => toast.error("Không lưu được tiến độ, kiểm tra kết nối mạng."));
}

/** Cả hai giọng đều có audio và phiên âm khác nhau → ghép phiên âm dưới từng nút nghe */
export const pairedIpa = (w: VocabWord) =>
  hasDistinctAccentIpa(w) && Object.keys(ACCENTS).filter((a) => w.audioVariants[a]).length >= 2;

/** Một nút "Nghe"; từ có nhiều giọng (Mỹ / Anh) thì mỗi giọng một nút, bấm giọng nào thì nhớ giọng đó */
export function SpeakButton({ w, className, showIpa }: { w: VocabWord; className?: string; showIpa?: boolean }) {
  // Thứ tự cố định (Mỹ trước Anh); jsonb tự sắp khoá nên không dựa vào thứ tự của audioVariants
  const accents = Object.keys(ACCENTS).filter((a) => w.audioVariants[a]);
  if (accents.length < 2)
    return (
      <Button
        size="sm"
        variant="ghost"
        className={cn("gap-1.5", className)}
        onClick={(e) => {
          e.stopPropagation();
          pronounce(w.word, audioFor(w));
        }}
      >
        <Volume2 className="h-4 w-4" /> Nghe
      </Button>
    );
  return (
    <div className={cn("flex justify-center", showIpa ? "gap-5" : "gap-1", className)}>
      {accents.map((a) => (
        <div key={a} className="flex flex-col items-center">
          <Button
            size="sm"
            variant="ghost"
            className="gap-1.5"
            onClick={(e) => {
              e.stopPropagation();
              setPreferredAccent(a);
              pronounce(w.word, w.audioVariants[a], a);
            }}
          >
            <Volume2 className="h-4 w-4" /> {ACCENTS[a].label}
          </Button>
          {/* Phiên âm của đúng giọng này nằm ngay dưới nút nghe của nó */}
          {showIpa && <span className="text-sm text-muted-foreground">{w.phoneticVariants[a]}</span>}
        </div>
      ))}
    </div>
  );
}

export function ExampleBox({ text, vi }: { text: string; vi?: string }) {
  if (!text) return null;
  return (
    <div className="rounded-xl bg-muted/60 p-3 text-sm">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">Ví dụ</div>
      <div className="mt-1 italic">“{text}”</div>
      {vi && <div className="mt-0.5 text-muted-foreground">{vi}</div>}
    </div>
  );
}

function RoundSummary({
  title,
  lines,
  missed,
  onRestart,
  restartLabel = "Làm lại",
}: {
  title: string;
  lines: string[];
  missed?: VocabWord[];
  onRestart?: () => void;
  restartLabel?: string;
}) {
  return (
    <Card className="mx-auto max-w-2xl border-0 shadow-(--shadow-card)">
      <CardContent className="space-y-4 p-8 text-center">
        <PartyPopper className="mx-auto h-10 w-10 text-primary" />
        <div className="font-display text-xl font-bold">{title}</div>
        <div className="space-y-1 text-sm text-muted-foreground">
          {lines.map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
        {!!missed?.length && (
          <div className="rounded-xl bg-muted/60 p-3 text-left text-sm">
            <div className="mb-1 text-xs uppercase tracking-wider text-muted-foreground">
              Cần ôn lại
            </div>
            <ul className="space-y-0.5">
              {missed.map((w) => (
                <li key={w.id}>
                  <span className="font-semibold">{w.word}</span>
                  <span className="text-muted-foreground"> · {w.meaning}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {onRestart && (
          <Button onClick={onRestart} variant="outline" className="gap-1.5">
            <RefreshCcw className="h-4 w-4" /> {restartLabel}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

/* ---------- Flashcard (lặp lại ngắt quãng) ---------- */

const GRADES: { q: SrsQuality; label: string; key: string; cls: string }[] = [
  // Class cố định (Tailwind không sinh được class ghép động như `border-${color}`)
  { q: "again", label: "Quên", key: "1", cls: "border-destructive text-destructive hover:bg-destructive/10" },
  { q: "hard", label: "Khó", key: "2", cls: "border-warning text-warning-foreground hover:bg-warning/15" },
  { q: "good", label: "Tốt", key: "3", cls: "border-success text-success hover:bg-success/10" },
  { q: "easy", label: "Dễ", key: "4", cls: "border-primary text-primary hover:bg-primary/10" },
];

/** Thẻ vừa bấm "Quên" quay lại cuối phiên; khi đó lịch của nó là thẻ mới */
const RELEARN_PREVIEWS: Record<SrsQuality, string> = {
  again: "10 phút",
  hard: "1 ngày",
  good: "2 ngày",
  easy: "4 ngày",
  known: "", // thẻ đã từng chấm trong phiên: không còn là thẻ mới nên không có nút "đã biết"
};

/**
 * Phiên học bằng thẻ: lật thẻ rồi tự chấm 4 mức; hệ thống xếp lịch ôn kế tiếp (nhãn dưới mỗi nút).
 * Phím tắt: Space lật thẻ, 1–4 chấm.
 */
export function FlashcardSession({
  load,
  emptyState,
  onGraded,
  onFinished,
}: {
  load: () => Promise<VocabWord[]>;
  emptyState: React.ReactNode;
  /** Sau mỗi lần chấm (tiến độ đã đổi) */
  onGraded?: () => void;
  onFinished?: () => void;
}) {
  const [cards, setCards] = useState<VocabWord[] | null>(null);
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  // Mặt sau: họ từ / đồng nghĩa / trái nghĩa thu gọn, bấm "Xem chi tiết" mới mở (giữ thẻ gọn)
  const [details, setDetails] = useState(false);
  // Lật thẻ luôn gập "Xem chi tiết" lại: chi tiết của mặt này không đi theo sang mặt kia
  const flip = useCallback((next?: boolean) => {
    setFlipped((f) => next ?? !f);
    setDetails(false);
  }, []);
  const [tally, setTally] = useState<Record<SrsQuality, number>>({ again: 0, hard: 0, good: 0, easy: 0, known: 0 });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let alive = true;
    load()
      .then((c) => alive && setCards(c))
      .catch((e: Error) => alive && setLoadError(e.message));
    return () => {
      alive = false;
    };
  }, [load, round]);

  const w = cards?.[i];
  // Tự đọc từ một lần khi thẻ mới hiện ra (từ mới hoặc thẻ "Quên" quay lại); lật thẻ không đọc lại.
  // Phụ thuộc vào vị trí thẻ: thẻ quay lại cùng id vẫn được đọc.
  const hasCard = !!w;
  useEffect(() => {
    if (w) pronounce(w.word, audioFor(w));
  }, [i, hasCard]); // eslint-disable-line react-hooks/exhaustive-deps
  const reviewedWords = new Set(cards?.slice(0, i).map((c) => c.id)).size;

  const grade = useCallback(
    (q: SrsQuality) => {
      if (!w || !cards) return;
      record(w.id, q, "flashcard", onGraded);
      setTally((t) => ({ ...t, [q]: t[q] + 1 }));
      if (q === "again") setCards([...cards, { ...w, previews: RELEARN_PREVIEWS }]);
      setFlipped(false);
      setDetails(false);
      setI((v) => v + 1);
      if (i + 1 >= cards.length && q !== "again") onFinished?.();
    },
    [w, cards, i, onGraded, onFinished],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!w || (e.target as HTMLElement)?.closest("input, textarea")) return;
      if (e.code === "Space") {
        e.preventDefault();
        flip();
      } else if (flipped) {
        const g = GRADES.find((x) => x.key === e.key);
        if (g) grade(g.q);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [w, flipped, grade, flip]);

  if (loadError)
    return <div className="p-10 text-center text-sm text-destructive">{loadError}</div>;
  if (!cards)
    return (
      <div className="flex flex-col items-center justify-center p-10 text-muted-foreground">
        <Loader2 className="mb-2 h-6 w-6 animate-spin" /> Đang tải thẻ...
      </div>
    );
  if (cards.length === 0) return <>{emptyState}</>;
  if (!w) {
    const total = tally.again + tally.hard + tally.good + tally.easy + tally.known;
    return (
      <RoundSummary
        title="Xong phiên học!"
        lines={[
          `Bạn đã ôn ${new Set(cards.map((c) => c.id)).size} từ qua ${total} lượt.`,
          `Quên ${tally.again} · Khó ${tally.hard} · Tốt ${tally.good} · Dễ ${tally.easy}` +
            (tally.known ? ` · Đã biết ${tally.known}` : ""),
          "Các từ sẽ quay lại đúng lúc cần ôn.",
        ]}
        onRestart={() => {
          setCards(null);
          setI(0);
          setTally({ again: 0, hard: 0, good: 0, easy: 0, known: 0 });
          setRound((r) => r + 1);
        }}
        restartLabel="Tải thẻ còn lại"
      />
    );
  }

  const previews = w.previews ?? RELEARN_PREVIEWS;
  const remaining = cards.length - i;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Còn {remaining} thẻ
          {!w.progress && (
            <Badge variant="outline" className="ml-2 h-5 px-1.5 text-[10px]">
              Từ mới
            </Badge>
          )}
        </span>
        <span className="hidden sm:inline">Space: lật thẻ · 1–4: chấm</span>
      </div>
      <Progress value={(i / cards.length) * 100} className="h-1.5" />

      <div
        role="button"
        tabIndex={0}
        onClick={() => flip()}
        className="relative flex min-h-70 w-full cursor-pointer items-center justify-center rounded-3xl border bg-card p-8 text-center shadow-(--shadow-card) transition hover:shadow-lg sm:min-h-85"
      >
        {!flipped ? (
          <div className="space-y-3">
            {w.pos && (
              <Badge variant="outline" className="bg-background/60">
                {w.pos}
              </Badge>
            )}
            <div className="font-display text-4xl font-bold text-foreground sm:text-5xl">
              {w.word}
            </div>
            {/* Mỹ / Anh đọc khác nhau: mỗi nút nghe kèm phiên âm của giọng đó; ngược lại hiện phiên âm chung phía trên */}
            {!pairedIpa(w) && <PhoneticText w={w} className="block text-sm text-muted-foreground" />}
            <SpeakButton w={w} showIpa={pairedIpa(w)} className="mt-2" />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="font-display text-lg font-semibold text-muted-foreground">
              {w.word}
            </div>
            <div className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
              {w.meaning || <span className="text-muted-foreground">(chưa có nghĩa)</span>}
            </div>
            {w.meaningEn && <div className="text-sm text-muted-foreground">{w.meaningEn}</div>}
            {w.example && (
              <div className="mx-auto max-w-md rounded-xl bg-background/60 p-3 text-sm">
                <div className="italic text-muted-foreground">“{w.example}”</div>
                {w.exampleVi && <div className="mt-0.5 text-muted-foreground/80">{w.exampleVi}</div>}
              </div>
            )}
            {hasWordDetails(w) && (
              <div onClick={(e) => e.stopPropagation()} className="flex flex-col items-center gap-2">
                <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => setDetails((d) => !d)}>
                  {details ? "Ẩn chi tiết" : "Xem chi tiết"}
                </Button>
                {details && <WordDetails w={w} className="max-w-lg" />}
              </div>
            )}
            <SpeakButton w={w} />
          </div>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {!flipped ? (
          <>
            <Button onClick={() => flip(true)} size="lg" className="w-full min-w-50 sm:w-auto">
              <RotateCw className="mr-2 h-4 w-4" /> Xem đáp án
            </Button>
            {/* Chỉ với từ chưa từng ôn: bỏ qua từ đã biết sẵn, từ vẫn quay lại ôn một lần sau ít ngày để xác nhận */}
            {!w.progress && previews.known && (
              <Button
                variant="outline"
                size="lg"
                className="w-full min-w-50 sm:w-auto"
                onClick={() => grade("known")}
              >
                <CheckCircle2 className="mr-2 h-4 w-4" /> Tôi đã biết từ này
              </Button>
            )}
          </>
        ) : (
          <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-4">
            {GRADES.map((g) => (
              <Button
                key={g.q}
                variant="outline"
                className={cn("h-auto flex-col py-2", g.cls)}
                onClick={() => grade(g.q)}
              >
                <span className="font-semibold">{g.label}</span>
                <span className="text-[10px] opacity-70">{previews[g.q]}</span>
              </Button>
            ))}
          </div>
        )}
      </div>
      {reviewedWords > 0 && (
        <div className="text-center text-[11px] text-muted-foreground">
          Đã ôn {reviewedWords} từ trong phiên này
        </div>
      )}
    </div>
  );
}

/* ---------- Trắc nghiệm ---------- */

/** Số phương án mỗi câu; bộ từ ít hơn thì lấy thêm nghĩa gây nhiễu từ kho từ chung */
const QUIZ_OPTIONS = 4;
/** Cần ít nhất ngần này phương án (gồm đáp án đúng) mới ra được câu hỏi */
const QUIZ_MIN_OPTIONS = 2;

/** Chọn nghĩa đúng. Đúng/sai được ghi vào tiến độ (sai = quên; đúng chỉ đẩy lịch khi từ đến hạn). */
export function QuizMode({ words, onAnswered }: { words: VocabWord[]; onAnswered?: () => void }) {
  const pool = useMemo(() => words.filter((w) => w.meaning), [words]);
  const [order, setOrder] = useState(() => shuffle(pool));
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [missed, setMissed] = useState<VocabWord[]>([]);

  // Bộ từ quá ít để có đủ 4 phương án: lấy thêm từ kho chung làm nghĩa gây nhiễu (null = đang tải)
  const needExtra = pool.length > 0 && pool.length < QUIZ_OPTIONS;
  const [extra, setExtra] = useState<VocabWord[] | null>(null);
  useEffect(() => {
    if (!needExtra) return;
    let cancelled = false;
    searchVocabulary("", 60)
      .then((list) => !cancelled && setExtra(list.filter((x) => x.meaning)))
      .catch(() => !cancelled && setExtra([])); // kho không tải được: vẫn làm với số phương án có sẵn
    return () => {
      cancelled = true;
    };
  }, [needExtra]);

  const w = order[i];

  const options = useMemo(() => {
    if (!w) return [];
    const meanings = new Set([w.meaning]);
    // Ưu tiên phương án cùng từ loại cho khó đoán hơn; từ trong bộ trước, thiếu thì từ kho
    const byPos = (list: VocabWord[]) =>
      shuffle(list.filter((x) => x.id !== w.id)).sort((a, b) => Number(b.pos === w.pos) - Number(a.pos === w.pos));
    for (const o of [...byPos(pool), ...byPos(extra ?? [])]) {
      if (meanings.size >= QUIZ_OPTIONS) break;
      meanings.add(o.meaning);
    }
    return shuffle([...meanings]);
  }, [w, pool, extra]);

  if (pool.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        Bộ này chưa có từ nào có nghĩa để làm trắc nghiệm.
      </div>
    );
  }
  if (needExtra && extra === null) {
    return (
      <div className="flex h-40 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (w && options.length < QUIZ_MIN_OPTIONS) {
    return (
      <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        Chưa đủ nghĩa để tạo phương án trắc nghiệm. Hãy thêm từ vào bộ rồi thử lại.
      </div>
    );
  }

  if (!w) {
    const correct = order.length - missed.length;
    return (
      <RoundSummary
        title={`Đúng ${correct}/${order.length} câu`}
        lines={[missed.length ? "Các từ sai đã được đưa vào lịch ôn sớm." : "Xuất sắc, không sai câu nào!"]}
        missed={missed}
        onRestart={() => {
          setOrder(shuffle(pool));
          setI(0);
          setPicked(null);
          setMissed([]);
        }}
      />
    );
  }

  const answer = (opt: string) => {
    if (picked) return;
    setPicked(opt);
    const ok = opt === w.meaning;
    if (!ok) setMissed((m) => [...m, w]);
    record(w.id, ok ? "good" : "again", "quiz", onAnswered);
  };

  const next = () => {
    setPicked(null);
    setI((v) => v + 1);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Câu {i + 1} / {order.length}
        </span>
        <span>
          Đúng: <span className="font-semibold text-foreground">{i + (picked ? 1 : 0) - missed.length}</span>
        </span>
      </div>
      <Progress value={(i / order.length) * 100} className="h-1.5" />

      <Card className="border-0 shadow-(--shadow-card)">
        <CardContent className="space-y-5 p-6 sm:p-8">
          <div className="text-center">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Nghĩa của từ nào?</div>
            <div className="mt-2 font-display text-3xl font-bold sm:text-4xl">{w.word}</div>
            <div className="mt-1 flex items-center justify-center gap-1 text-xs text-muted-foreground">
              {w.pos && <span>{w.pos}</span>}
              {(w.phonetic || Object.keys(w.phoneticVariants).length > 0) && (
                <span>
                  · <PhoneticText w={w} />
                </span>
              )}
              <SpeakButton w={w} className="h-6 px-1.5 text-xs" />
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
                    showState && isCorrect && "border-success bg-success/10 font-medium text-success",
                    showState && isPicked && !isCorrect && "border-destructive bg-destructive/10",
                    showState && !isCorrect && !isPicked && "opacity-60",
                  )}
                >
                  <span className="flex-1">{opt}</span>
                  {showState && isCorrect && <Check className="h-4 w-4 text-success" />}
                  {showState && isPicked && !isCorrect && <X className="h-4 w-4 text-destructive" />}
                </button>
              );
            })}
          </div>

          {picked && <ExampleBox text={w.example} vi={w.exampleVi} />}

          <div className="flex justify-end">
            <Button onClick={next} disabled={!picked}>
              {i + 1 < order.length ? "Câu tiếp" : "Xem kết quả"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ---------- Gõ từ ---------- */

const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Nhìn nghĩa, gõ lại từ tiếng Anh. Bỏ qua = tính là quên. */
export function TypingMode({ words, onAnswered }: { words: VocabWord[]; onAnswered?: () => void }) {
  const pool = useMemo(() => words.filter((w) => w.meaning), [words]);
  const [order, setOrder] = useState(() => shuffle(pool));
  const [i, setI] = useState(0);
  const [val, setVal] = useState("");
  const [checked, setChecked] = useState(false);
  const [missed, setMissed] = useState<VocabWord[]>([]);

  const w = order[i];

  if (pool.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        Bộ này chưa có từ nào có nghĩa để luyện gõ.
      </div>
    );
  }

  if (!w) {
    const correct = order.length - missed.length;
    return (
      <RoundSummary
        title={`Đúng ${correct}/${order.length} từ`}
        lines={[missed.length ? "Các từ sai đã được đưa vào lịch ôn sớm." : "Chính tả hoàn hảo!"]}
        missed={missed}
        onRestart={() => {
          setOrder(shuffle(pool));
          setI(0);
          setVal("");
          setChecked(false);
          setMissed([]);
        }}
      />
    );
  }

  const correct = normalize(val) === normalize(w.word);

  const submit = (skip = false) => {
    if (checked || (!val && !skip)) return;
    const ok = !skip && correct;
    setChecked(true);
    if (!ok) setMissed((m) => [...m, w]);
    record(w.id, ok ? "good" : "again", "typing", onAnswered);
    if (ok) pronounce(w.word, audioFor(w));
  };

  const next = () => {
    setChecked(false);
    setVal("");
    setI((v) => v + 1);
  };

  const hint = w.word
    .split("")
    .map((c, idx) => (idx === 0 || c === " " || c === "-" ? c : "_"))
    .join(" ");

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Câu {i + 1} / {order.length}
        </span>
        <span>
          Đúng: <span className="font-semibold text-foreground">{i + (checked ? 1 : 0) - missed.length}</span>
        </span>
      </div>
      <Progress value={(i / order.length) * 100} className="h-1.5" />

      <Card className="border-0 shadow-(--shadow-card)">
        <CardContent className="space-y-5 p-6 sm:p-8">
          <div className="text-center">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Gõ từ tiếng Anh cho nghĩa</div>
            <div className="mt-2 font-display text-2xl font-bold sm:text-3xl">{w.meaning}</div>
            <div className="mt-2 font-mono text-sm tracking-wider text-muted-foreground">{hint}</div>
            {w.pos && <div className="mt-1 text-xs text-muted-foreground">Loại từ: {w.pos}</div>}
          </div>

          <div className="space-y-2">
            <Input
              autoFocus
              value={val}
              onChange={(e) => setVal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  if (checked) next();
                  else submit();
                }
              }}
              placeholder="Gõ từ ở đây rồi Enter…"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              className={cn(
                "h-12 text-center font-display text-lg",
                checked && correct && "border-success bg-success/5",
                checked && !correct && "border-destructive bg-destructive/5",
              )}
              readOnly={checked}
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
                    <X className="h-4 w-4" /> Đáp án đúng: <span className="font-bold">{w.word}</span>
                    <SpeakButton w={w} className="h-6 px-1.5 text-xs" />
                  </>
                )}
              </div>
            )}
          </div>

          {checked && <ExampleBox text={w.example} vi={w.exampleVi} />}

          <div className="flex justify-between">
            {!checked ? (
              <>
                <Button variant="ghost" onClick={() => submit(true)}>
                  Không nhớ
                </Button>
                <Button onClick={() => submit()} disabled={!val}>
                  Kiểm tra
                </Button>
              </>
            ) : (
              <Button className="ml-auto" onClick={next}>
                {i + 1 < order.length ? "Câu tiếp" : "Xem kết quả"}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
