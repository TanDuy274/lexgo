"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  ListChecks,
  Loader2,
  MessageCircleQuestion,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipForward,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/lib/auth";
import { EmptyState } from "@/components/lexgo/empty-state";
import { cn } from "@/lib/utils";
import { partLabel } from "@/lib/toeic";
import {
  betterResult,
  fetchDictationSession,
  recordDictationProgress,
  type DictationResult,
  type DictationSession as Session,
} from "@/lib/dictation-api";
import { useDictationAudio } from "./useDictationAudio";
import { Waveform } from "./Waveform";
import { FillPane } from "./FillPane";
import { FlipPane } from "./FlipPane";
import { LEVELS, normalize, pickHidden, tokenize, type Level } from "./words";

type Mode = "chep" | "check" | "full";
const MODES: { value: Mode; label: string }[] = [
  { value: "chep", label: "Nghe chép" },
  { value: "check", label: "Nghe check" },
  { value: "full", label: "Nghe full" },
];
const RATES = [0.5, 0.75, 1, 1.25];
const BACK_HREF = "/practice/listening?tab=dictation";

/** Vị trí trong Part: bài thứ `item` (câu lẻ / đoạn), câu thứ `seg` trong bài */
type Pos = { item: number; seg: number };
const keyOf = (p: Pos) => `${p.item}:${p.seg}`;

const RESULT_LABEL: Record<DictationResult, { text: string; className: string }> = {
  correct: { text: "Đã tự điền đúng", className: "bg-success/15 text-success" },
  checked: { text: "Đã lật kiểm tra", className: "bg-primary/10 text-primary" },
  revealed: { text: "Đã xem đáp án", className: "bg-warning/20 text-foreground" },
};
const RESULT_DOT: Record<DictationResult, string> = {
  correct: "bg-success",
  checked: "bg-primary",
  revealed: "bg-warning",
};

export function DictationSession({ testId }: { testId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const part = Number(searchParams.get("part")) || 1;
  const modeParam = searchParams.get("mode") as Mode | null;
  const mode: Mode = MODES.some((m) => m.value === modeParam) ? modeParam! : "chep";

  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState(false);
  const [pos, setPos] = useState<Pos>({ item: 0, seg: 0 });
  const [level, setLevel] = useState<Level>(50);
  const [loop, setLoopState] = useState(false);
  const [autoNext, setAutoNext] = useState(true);
  const [showScript, setShowScript] = useState(true);
  const [revealed, setRevealed] = useState(false);
  // Số lần đã phát từng câu, chữ đã gõ (theo câu + mức), từ đã lật (theo câu + mức)
  const [plays, setPlays] = useState<Record<string, number>>({});
  const [typed, setTyped] = useState<Record<string, Record<number, string>>>({});
  const [flips, setFlips] = useState<Record<string, number[]>>({});
  // Tiến độ đã lưu: progress[bài][câu] = kết quả
  const [progress, setProgress] = useState<Record<number, Record<number, DictationResult>>>({});
  const [listOpen, setListOpen] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    let alive = true;
    fetchDictationSession(testId, part)
      .then((s) => {
        if (!alive) return;
        const saved: Record<number, Record<number, DictationResult>> = {};
        s.items.forEach((it, i) => {
          saved[i] = Object.fromEntries(Object.entries(it.progress ?? {}).map(([k, v]) => [Number(k), v]));
        });
        // Mở lại: tiếp tục từ câu chưa làm đầu tiên
        let resume: Pos = { item: 0, seg: 0 };
        outer: for (let i = 0; i < s.items.length; i++) {
          for (let j = 0; j < s.items[i].segments.length; j++) {
            if (!saved[i]?.[j]) {
              resume = { item: i, seg: j };
              break outer;
            }
          }
        }
        setProgress(saved);
        setPos(resume);
        setSession(s);
      })
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [testId, part]);

  const items = useMemo(() => session?.items ?? [], [session]);
  const item = items[pos.item];
  const segs = useMemo(() => item?.segments ?? [], [item]);

  // Nghe full: hết bài thì sang bài kế tiếp nếu bật "Tự phát". Hook audio tạo sau callback này nên
  // lấy hàm điều khiển qua ref.
  const controls = useRef<{ load: (src: string) => void; playFrom: (t: number) => void } | null>(null);
  const onEnded = useCallback(() => {
    const next = items[pos.item + 1];
    if (mode === "full" && autoNext && next && controls.current) {
      setPos({ item: pos.item + 1, seg: 0 });
      controls.current.load(next.audioUrl);
      controls.current.playFrom(0);
    }
  }, [mode, autoNext, pos.item, items]);
  const { audioRef, playing, time, rate, setRate, setLoop, load, playRange, playFrom, pause } =
    useDictationAudio(onEnded);
  useEffect(() => {
    controls.current = { load, playFrom };
  }, [load, playFrom]);

  // Nghe full: câu đang hiện chạy theo audio
  const fullSeg = useMemo(() => {
    let idx = 0;
    segs.forEach((s, i) => {
      if (s.start <= time + 0.05) idx = i;
    });
    return idx;
  }, [segs, time]);
  const segIdx = mode === "full" ? fullSeg : pos.seg;
  const seg = segs[segIdx];

  const setMode = (m: Mode) => {
    pause();
    if (mode === "full") setPos({ item: pos.item, seg: fullSeg });
    const q = new URLSearchParams(searchParams);
    q.set("mode", m);
    router.replace(`${pathname}?${q}`, { scroll: false });
  };

  /** Sang câu khác (có thể sang bài khác) rồi phát */
  const goTo = (p: Pos) => {
    const target = items[p.item];
    const s = target?.segments[p.seg];
    if (!s) return;
    setRevealed(false);
    setPos(p);
    load(target.audioUrl);
    if (mode === "full") return playFrom(s.start);
    playRange(s.start, s.end, loop);
    setPlays((c) => ({ ...c, [keyOf(p)]: (c[keyOf(p)] ?? 0) + 1 }));
  };
  const cur: Pos = { item: pos.item, seg: segIdx };
  const nextPos: Pos | null =
    segIdx + 1 < segs.length
      ? { item: pos.item, seg: segIdx + 1 }
      : pos.item + 1 < items.length
        ? { item: pos.item + 1, seg: 0 }
        : null;
  const prevPos: Pos | null =
    segIdx > 0
      ? { item: pos.item, seg: segIdx - 1 }
      : pos.item > 0
        ? { item: pos.item - 1, seg: items[pos.item - 1].segments.length - 1 }
        : null;

  const replay = () => goTo(cur);
  const togglePlay = () => {
    if (playing) return pause();
    if (mode === "full") {
      const end = item ? item.duration - 0.1 : 0;
      playFrom(time >= end ? 0 : time);
    } else replay();
  };
  const toggleLoop = () => {
    setLoopState((l) => !l);
    setLoop(!loop);
  };
  const cycleRate = () => setRate(RATES[(RATES.indexOf(rate) + 1) % RATES.length]);

  /** Ghi kết quả câu (chỉ nâng, không hạ); chưa đăng nhập thì chỉ hiện trên trang */
  const mark = (p: Pos, result: DictationResult) => {
    const prev = progress[p.item]?.[p.seg];
    if (prev && betterResult(prev, result) === prev) return;
    setProgress((g) => ({ ...g, [p.item]: { ...g[p.item], [p.seg]: betterResult(g[p.item]?.[p.seg], result) } }));
    const track = items[p.item];
    if (user && track) recordDictationProgress(track.id, p.seg, result).catch(() => {});
  };

  // Từ của câu hiện tại + từ bị che theo mức
  const tokens = useMemo(() => (seg ? tokenize(seg.text) : []), [seg]);
  const hidden = useMemo(() => pickHidden(tokens, level), [tokens, level]);
  const stateKey = `${keyOf(cur)}:${level}`;
  const values = typed[stateKey] ?? {};
  const flipped = new Set(flips[stateKey] ?? []);
  const filledAll = [...hidden].every((i) => normalize(values[i] ?? "") === normalize(tokens[i].text));
  const done =
    mode === "chep" ? filledAll || revealed : mode === "check" ? [...hidden].every((i) => flipped.has(i)) : true;

  const flip = (idxs: number[]) => {
    const all = new Set([...flipped, ...idxs]);
    setFlips((f) => ({ ...f, [stateKey]: [...new Set([...(f[stateKey] ?? []), ...idxs])] }));
    if ([...hidden].every((i) => all.has(i))) mark(cur, "checked");
  };
  const curResult = progress[cur.item]?.[cur.seg];
  const doneCount = Object.values(progress).reduce((n, r) => n + Object.keys(r).length, 0);
  const totalCount = items.reduce((n, it) => n + it.segments.length, 0);
  const flipNext = (n: number) => flip([...hidden].filter((i) => !flipped.has(i)).sort((a, b) => a - b).slice(0, n));

  // Phím tắt khi không gõ trong ô: Space phát / dừng, ← → đổi câu
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      if (e.key === " ") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowRight" && nextPos) goTo(nextPos);
      else if (e.key === "ArrowLeft" && prevPos) goTo(prevPos);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const askHref = seg
    ? `/ai-coach?q=${encodeURIComponent(
        `Giải thích giúp mình câu nghe TOEIC ${partLabel(part)} này: "${seg.text}". ` +
          "Nghĩa của câu, từ vựng / cụm từ đáng chú ý và chỗ dễ nghe nhầm (nối âm, nuốt âm).",
      )}`
    : "/ai-coach";

  // Sóng: Nghe full vẽ cả bài; Nghe chép / check chỉ vẽ câu đang luyện, tiến độ chạy hết khung
  const range = mode === "full" || !seg ? null : { start: seg.start, end: seg.end };
  const waveTime =
    range && (time < range.start - 0.3 || time > range.end + 0.3) ? range.start : time;

  const header = (
    <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="ghost" size="sm" className="h-9 gap-1.5 px-2" nativeButton={false} render={<Link href={BACK_HREF} />}>
            <ArrowLeft className="h-4 w-4" /> Thoát
          </Button>
          <div className="hidden min-w-0 sm:block">
            <p className="truncate font-display text-sm font-semibold">{session?.test.title ?? "Nghe chép"}</p>
            <p className="truncate text-xs text-muted-foreground">
              {partLabel(part)}
              {items.length > 0 && ` · Bài ${pos.item + 1}/${items.length} · Đã làm ${doneCount}/${totalCount} câu`}
            </p>
          </div>
          {items.length > 0 && (
            <Button
              variant="outline"
              size="icon"
              className="shrink-0 rounded-lg"
              onClick={() => setListOpen(true)}
              aria-label="Danh sách câu"
              title="Danh sách câu"
            >
              <ListChecks className="h-4 w-4" />
            </Button>
          )}
        </div>
        <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)}>
          <TabsList className="h-10 rounded-xl bg-muted/60 p-1">
            {MODES.map((m) => (
              <TabsTrigger
                key={m.value}
                value={m.value}
                className="rounded-lg px-3 text-sm data-active:bg-primary data-active:text-primary-foreground sm:px-4"
              >
                {m.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
    </header>
  );

  if (error || (session && items.length === 0)) {
    return (
      <div className="min-h-dvh bg-muted/20">
        {header}
        <div className="mx-auto max-w-5xl p-4 sm:p-6">
          <div className="rounded-2xl border bg-card p-6">
            <EmptyState
              icon={RotateCcw}
              message={error ? "Không tải được bài nghe chép. Thử tải lại trang." : "Part này chưa có bài nghe chép."}
              action={
                <Button variant="outline" size="sm" nativeButton={false} render={<Link href={BACK_HREF} />}>
                  Quay lại danh sách
                </Button>
              }
            />
          </div>
        </div>
      </div>
    );
  }

  if (!session || !item || !seg) {
    return (
      <div className="min-h-dvh bg-muted/20">
        {header}
        <div className="flex h-60 items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  const isPhoto = part === 1;

  return (
    <div className="min-h-dvh bg-muted/20">
      {header}
      <audio ref={audioRef} src={item.audioUrl} preload="auto" className="hidden" />

      {/* Danh sách câu: trạng thái từng câu, bấm để nhảy tới */}
      <Sheet open={listOpen} onOpenChange={setListOpen}>
        <SheetContent side="right" className="w-80 gap-0 p-0 sm:w-96">
          <SheetHeader className="border-b">
            <SheetTitle>Danh sách câu</SheetTitle>
            <p className="text-xs text-muted-foreground">
              Đã làm {doneCount}/{totalCount} câu
              {!user && " · Đăng nhập để lưu tiến độ"}
            </p>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              {(Object.keys(RESULT_LABEL) as DictationResult[]).map((r) => (
                <span key={r} className="flex items-center gap-1">
                  <span className={cn("size-2 rounded-full", RESULT_DOT[r])} /> {RESULT_LABEL[r].text.replace("Đã ", "")}
                </span>
              ))}
            </div>
          </SheetHeader>
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {items.map((it, i) => (
              <div key={it.id}>
                <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  Bài {i + 1}
                  {it.orderNos.length > 0 &&
                    ` · Câu hỏi ${it.orderNos[0]}${it.orderNos.length > 1 ? `–${it.orderNos[it.orderNos.length - 1]}` : ""}`}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {it.segments.map((sg, j) => {
                    const r = progress[i]?.[j];
                    const here = i === cur.item && j === cur.seg;
                    return (
                      <button
                        key={j}
                        type="button"
                        title={sg.text}
                        onClick={() => {
                          setListOpen(false);
                          goTo({ item: i, seg: j });
                        }}
                        className={cn(
                          "relative grid size-8 place-items-center rounded-lg border text-xs font-medium tabular-nums transition-colors hover:border-primary",
                          here && "border-primary ring-2 ring-primary/30",
                          r ? "border-transparent bg-muted" : "bg-background",
                        )}
                      >
                        {j + 1}
                        {r && <span className={cn("absolute -right-0.5 -top-0.5 size-2.5 rounded-full", RESULT_DOT[r])} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      <main className="mx-auto max-w-5xl space-y-4 p-4 sm:space-y-5 sm:p-6">
        {/* Player */}
        <section className="rounded-2xl border bg-card p-4 shadow-(--shadow-card) sm:p-6">
          <Waveform
            peaks={item.peaks}
            start={range ? range.start : 0}
            end={range ? range.end : item.duration}
            time={waveTime}
            onSeek={(t) => {
              if (mode === "full" || !range) return playFrom(t);
              // Nghe chép / check: phát tiếp từ chỗ bấm tới hết câu
              playRange(t, range.end, loop);
            }}
          />
          <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:gap-2">
            <div>
              {mode === "full" ? (
                <Button variant="outline" className="h-10 gap-1.5 rounded-xl px-2.5 sm:px-3" onClick={() => playFrom(0)}>
                  <RotateCcw className="h-4 w-4" /> <span className="hidden sm:inline">Từ đầu</span>
                </Button>
              ) : (
                <Button variant="outline" className="h-10 gap-1.5 rounded-xl px-2.5 sm:gap-2 sm:px-3" onClick={replay}>
                  <RotateCcw className="h-4 w-4 sm:hidden" />
                  <span className="hidden sm:inline">Phát lại</span>
                  <span className="rounded-md bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">
                    {plays[keyOf(cur)] ?? 0}
                  </span>
                </Button>
              )}
            </div>
            <div className="flex items-center gap-1.5 sm:gap-3">
              <Button
                variant="outline"
                size="icon-lg"
                className="size-10 rounded-xl sm:size-11"
                disabled={!prevPos}
                onClick={() => prevPos && goTo(prevPos)}
                aria-label="Câu trước"
              >
                <ChevronLeft className="h-5 w-5" />
              </Button>
              <button
                type="button"
                onClick={togglePlay}
                aria-label={playing ? "Tạm dừng" : "Phát"}
                className="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg transition hover:scale-105 sm:size-16"
              >
                {playing ? <Pause className="h-6 w-6" /> : <Play className="ml-0.5 h-6 w-6" />}
              </button>
              <Button
                variant="outline"
                size="icon-lg"
                className="size-10 rounded-xl sm:size-11"
                disabled={!nextPos}
                onClick={() => nextPos && goTo(nextPos)}
                aria-label="Câu sau"
              >
                <ChevronRight className="h-5 w-5" />
              </Button>
            </div>
            <div className="flex items-center justify-end gap-1.5 sm:gap-2">
              <Button
                variant="outline"
                className="h-10 min-w-10 rounded-xl px-2 tabular-nums sm:min-w-12 sm:px-2.5"
                onClick={cycleRate}
                title="Tốc độ phát"
              >
                {rate}x
              </Button>
              {mode === "full" ? (
                <Button
                  variant="outline"
                  className={cn("h-10 gap-1.5 rounded-xl px-2.5 sm:px-3", autoNext && "border-primary/40 bg-primary/10 text-primary")}
                  onClick={() => setAutoNext((v) => !v)}
                  aria-pressed={autoNext}
                  title="Hết bài thì tự phát bài tiếp theo"
                >
                  <SkipForward className="h-4 w-4 sm:hidden" />
                  <span className="hidden sm:inline">Tự phát</span>
                </Button>
              ) : (
                <Button
                  variant="outline"
                  className={cn("h-10 gap-1.5 rounded-xl px-2.5 sm:px-3", loop && "border-primary/40 bg-primary/10 text-primary")}
                  onClick={toggleLoop}
                  aria-pressed={loop}
                  title="Lặp lại câu đang nghe"
                >
                  <Repeat className="h-4 w-4 sm:hidden" />
                  <span className="hidden sm:inline">Tự lặp</span>
                </Button>
              )}
            </div>
          </div>
        </section>

        {/* Nội dung theo chế độ */}
        <section className="rounded-2xl border bg-card p-4 shadow-(--shadow-card) sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            {mode === "full" ? (
              <Segmented
                value={showScript ? "show" : "hide"}
                options={[
                  { value: "show", label: "Hiện script" },
                  { value: "hide", label: "Ẩn script" },
                ]}
                onChange={(v) => setShowScript(v === "show")}
              />
            ) : (
              <Segmented
                value={String(level)}
                options={LEVELS.map((l) => ({ value: String(l), label: `${l}%` }))}
                onChange={(v) => setLevel(Number(v) as Level)}
              />
            )}
            <div className="flex items-center gap-2">
              {mode === "chep" && (
                <Button
                  variant="outline"
                  size="icon-lg"
                  className={cn("rounded-xl", revealed && "border-warning bg-warning/15")}
                  onClick={() => {
                    if (!revealed && !filledAll) mark(cur, "revealed");
                    setRevealed((r) => !r);
                  }}
                  aria-pressed={revealed}
                  title={revealed ? "Ẩn đáp án" : "Hiện đáp án"}
                >
                  {revealed ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </Button>
              )}
              <Button
                variant="outline"
                className="h-11 gap-1.5 rounded-xl px-4"
                nativeButton={false} render={<Link href={askHref} target="_blank" rel="noreferrer" />}
              >
                <MessageCircleQuestion className="h-4 w-4" /> Hỏi bài
              </Button>
            </div>
          </div>

          <div className={cn("grid gap-4", item.imageUrl && "sm:grid-cols-[minmax(0,14rem)_1fr]")}>
            {item.imageUrl && (
              <figure className="overflow-hidden rounded-xl border bg-muted/30">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.imageUrl}
                  alt="Tranh của câu hỏi"
                  className={cn("max-h-56 w-full object-contain", isPhoto && "grayscale")}
                />
                {item.imageCredit?.name && (
                  <figcaption className="px-2 py-1 text-[11px] text-muted-foreground">
                    Ảnh:{" "}
                    <a href={item.imageCredit.profileUrl} target="_blank" rel="noreferrer" className="underline">
                      {item.imageCredit.name}
                    </a>{" "}
                    /{" "}
                    <a href={item.imageCredit.sourceUrl} target="_blank" rel="noreferrer" className="underline">
                      Unsplash
                    </a>
                  </figcaption>
                )}
              </figure>
            )}

            <div className="min-w-0 space-y-4">
              <div className="rounded-xl bg-muted/40 px-4 py-5 sm:px-6">
                <p className="mb-3 flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <span>
                    Câu {segIdx + 1}/{segs.length}
                  </span>
                  {(seg.label || seg.speaker) && (
                    <span className="rounded-md bg-background px-1.5 py-0.5 font-semibold text-foreground">
                      {seg.label === "Q" ? "Câu hỏi" : seg.label ? `(${seg.label})` : speakerLabel(seg.speaker)}
                    </span>
                  )}
                  {curResult && (
                    <span className={cn("ml-auto rounded-md px-1.5 py-0.5 font-semibold", RESULT_LABEL[curResult].className)}>
                      {RESULT_LABEL[curResult].text}
                    </span>
                  )}
                </p>
                {mode === "chep" && (
                  <FillPane
                    key={stateKey}
                    tokens={tokens}
                    hidden={hidden}
                    values={values}
                    revealed={revealed}
                    onChange={(i, v) => {
                      setTyped((t) => ({ ...t, [stateKey]: { ...t[stateKey], [i]: v } }));
                      const next = { ...values, [i]: v };
                      if ([...hidden].every((h) => normalize(next[h] ?? "") === normalize(tokens[h].text))) {
                        mark(cur, "correct");
                      }
                    }}
                    onEnter={() => (done && nextPos ? goTo(nextPos) : replay())}
                  />
                )}
                {mode === "check" && (
                  <FlipPane tokens={tokens} hidden={hidden} flipped={flipped} onFlip={(i) => flip([i])} />
                )}
                {mode === "full" &&
                  (showScript ? (
                    <p className="font-display text-lg leading-relaxed sm:text-xl">{seg.text}</p>
                  ) : (
                    <p className="text-sm text-muted-foreground">Script đang ẩn. Nghe và thử hiểu nội dung trước khi xem.</p>
                  ))}
              </div>

              {mode === "check" && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Lật từ</span>
                  {[1, 2, 3].map((n) => (
                    <Button key={n} variant="outline" className="h-9 rounded-xl px-3" disabled={done} onClick={() => flipNext(n)}>
                      {n} từ
                    </Button>
                  ))}
                  <Button variant="outline" className="h-9 rounded-xl px-3" disabled={done} onClick={() => flipNext(Infinity)}>
                    Tất cả
                  </Button>
                  {flipped.size > 0 && (
                    <Button
                      variant="ghost"
                      className="h-9 rounded-xl px-3 text-muted-foreground"
                      onClick={() => setFlips((f) => ({ ...f, [stateKey]: [] }))}
                    >
                      Úp lại
                    </Button>
                  )}
                </div>
              )}

              {mode === "chep" && !done && (
                <p className="text-xs italic text-muted-foreground">
                  Tắt bộ gõ tiếng Việt để tự chuyển ô khi điền đúng · Enter: nghe lại câu · Space / ← →: phát, đổi câu (khi
                  không ở trong ô)
                </p>
              )}

              {done && (mode !== "full" || showScript) && seg.translation && (
                <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3">
                  <p className="text-sm font-semibold text-primary">Dịch nghĩa</p>
                  <p className="mt-0.5 text-sm text-foreground/90">{seg.translation}</p>
                </div>
              )}

              {mode !== "full" && done && (
                <div className="flex justify-end">
                  {nextPos ? (
                    <Button className="h-10 gap-1.5 rounded-xl px-4" onClick={() => goTo(nextPos)}>
                      Câu tiếp theo <ChevronRight className="h-4 w-4" />
                    </Button>
                  ) : (
                    <Button variant="outline" className="h-10 rounded-xl px-4" nativeButton={false} render={<Link href={BACK_HREF} />}>
                      Xong Part này · Về danh sách
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

/** "W" / "Woman" → "Nữ", "M2" / "Man 2" → "Nam 2"; nhãn lạ giữ nguyên */
function speakerLabel(sp?: string | null) {
  const m = sp?.match(/^(W|Woman|M|Man)[\s-]?(\d)?/i);
  if (!m) return sp;
  const who = m[1].toLowerCase().startsWith("w") ? "Nữ" : "Nam";
  return m[2] ? `${who} ${m[2]}` : who;
}

function Segmented({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div role="radiogroup" className="inline-flex rounded-xl bg-muted/60 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors",
            value === o.value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
