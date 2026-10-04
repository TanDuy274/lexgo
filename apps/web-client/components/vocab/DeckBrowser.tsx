"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import {
  BookOpen,
  Search,
  ChevronRight,
  Layers,
  Sparkles,
  Plus,
  Loader2,
  Bookmark,
  RotateCcw,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { NOTEBOOK_DECK_NAME, type VocabDeck, type VocabStats } from "@/lib/vocab-data";
import { createVocabularySet, fetchVocabStats, fetchVocabularySets } from "@/lib/vocab-api";
import { DeckFormDialog } from "./DeckDialogs";

export function DeckBrowser({
  onOpen,
  onReview,
  refreshKey,
}: {
  onOpen: (deckId: string) => void;
  onReview: () => void;
  /** Đổi giá trị để tải lại (sau khi học / sửa bộ) */
  refreshKey: number;
}) {
  const [q, setQ] = useState("");
  const [decks, setDecks] = useState<VocabDeck[] | null>(null);
  const [stats, setStats] = useState<VocabStats | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [tab, setTab] = useState("topic");

  const load = useCallback(() => {
    fetchVocabularySets()
      .then(setDecks)
      .catch((e: Error) => {
        toast.error(e.message);
        setDecks([]);
      });
    fetchVocabStats()
      .then(setStats)
      .catch(() => setStats(null));
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  // Bộ hệ thống còn trống (admin đang soạn) thì chưa hiện cho học viên
  const topicDecks = useMemo(
    () => (decks ?? []).filter((d) => d.createdBy === null && d.wordCount > 0),
    [decks],
  );
  // Sổ tay lưu trữ luôn đứng đầu "Bộ của tôi"
  const myDecks = useMemo(
    () =>
      (decks ?? [])
        .filter((d) => d.createdBy !== null)
        .sort((a, b) => Number(b.title === NOTEBOOK_DECK_NAME) - Number(a.title === NOTEBOOK_DECK_NAME)),
    [decks],
  );

  const isLoading = decks === null;
  const due = stats?.dueCount ?? 0;

  return (
    <>
      <section className="relative overflow-hidden rounded-xl bg-primary p-6 text-primary-foreground sm:p-8">
        <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent/20 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <Badge className="mb-3 border-white/20 bg-white/10 text-primary-foreground backdrop-blur">
              <BookOpen className="mr-1 h-3 w-3" /> Vocab Lab
            </Badge>
            <h1 className="font-display text-3xl font-bold leading-tight sm:text-4xl">Từ vựng của tôi</h1>
            <p className="mt-2 max-w-xl text-sm text-primary-foreground/80 sm:text-base">
              Học theo <span className="font-semibold text-accent">bộ chủ đề</span> hoặc{" "}
              <span className="font-semibold text-accent">bộ của bạn</span>. Hệ thống nhắc ôn đúng lúc bạn sắp quên.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              { l: "Cần ôn", v: stats?.dueCount },
              { l: "Ôn hôm nay", v: stats?.reviewedToday },
              { l: "Đã thuộc", v: stats?.mastered },
            ].map((k) => (
              <div key={k.l} className="rounded-xl border border-white/15 bg-white/5 p-3 backdrop-blur">
                <div className="text-[10px] uppercase tracking-wider text-primary-foreground/60">{k.l}</div>
                <div className="mt-0.5 font-display text-lg font-bold">{k.v ?? "-"}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <Card className="mt-4 border-0 shadow-(--shadow-card)">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
              <RotateCcw className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display font-semibold">Ôn tập hôm nay</div>
              <div className="text-xs text-muted-foreground">
                {stats === null
                  ? "Ôn các từ đến hạn trên tất cả các bộ."
                  : due > 0
                    ? `${due} từ đến hạn ôn trên tất cả các bộ.`
                    : stats.total > 0
                      ? "Bạn đã ôn hết các từ đến hạn. Mở một bộ để học thêm từ mới."
                      : "Chưa có từ nào để ôn. Mở một bộ bên dưới để bắt đầu học."}
              </div>
            </div>
          </div>
          <Button onClick={onReview} disabled={due === 0} className="gap-1.5">
            Ôn ngay {due > 0 && `(${due})`} <ChevronRight className="h-4 w-4" />
          </Button>
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={setTab} className="space-y-5">
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <TabsList className="h-11 rounded-xl bg-muted/60 p-1">
            <TabsTrigger value="topic" className="rounded-lg px-4 text-sm data-[state=active]:shadow-sm">
              <Layers className="mr-2 h-4 w-4" /> Bộ theo chủ đề
            </TabsTrigger>
            <TabsTrigger value="mine" className="rounded-lg px-4 text-sm data-[state=active]:shadow-sm">
              <Sparkles className="mr-2 h-4 w-4" /> Bộ của tôi
            </TabsTrigger>
          </TabsList>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm bộ từ…" className="h-10 pl-9" />
          </div>
        </div>

        <TabsContent value="topic" className="relative mt-0 min-h-50">
          {isLoading ? (
            <Loading />
          ) : (
            <DeckGrid
              decks={filterDecks(topicDecks, q)}
              onOpen={onOpen}
              empty="Chưa có bộ từ nào. Quay lại sau nhé!"
            />
          )}
        </TabsContent>

        <TabsContent value="mine" className="relative mt-0 min-h-50 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Bôi đen một từ khi xem lại bài làm để lưu vào <b>{NOTEBOOK_DECK_NAME}</b>.
            </p>
            <Button variant="outline" className="gap-1.5" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Tạo bộ từ mới
            </Button>
          </div>
          {isLoading ? (
            <Loading />
          ) : (
            <DeckGrid
              decks={filterDecks(myDecks, q)}
              onOpen={onOpen}
              empty="Bạn chưa có bộ từ nào. Tạo bộ mới hoặc lưu từ khi xem lại bài làm."
            />
          )}
        </TabsContent>
      </Tabs>

      <DeckFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Tạo bộ từ mới"
        onSubmit={async (name, description) => {
          const deck = await createVocabularySet(name, description);
          toast.success("Đã tạo bộ từ. Thêm từ vào bộ để bắt đầu học.");
          onOpen(deck.id);
        }}
      />
    </>
  );
}

function Loading() {
  return (
    <div className="flex h-48 items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
    </div>
  );
}

function filterDecks(list: VocabDeck[], q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return list;
  return list.filter((d) => d.title.toLowerCase().includes(s) || d.description.toLowerCase().includes(s));
}

function DeckGrid({
  decks,
  onOpen,
  empty,
}: {
  decks: VocabDeck[];
  onOpen: (deckId: string) => void;
  empty: string;
}) {
  if (decks.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">{empty}</div>
    );
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {decks.map((deck) => {
        const learnedPct = deck.wordCount ? Math.round((deck.learnedCount / deck.wordCount) * 100) : 0;
        const isNotebook = deck.createdBy !== null && deck.title === NOTEBOOK_DECK_NAME;
        return (
          <button
            key={deck.id}
            onClick={() => !deck.locked && onOpen(deck.id)}
            aria-disabled={deck.locked}
            className={cn("group text-left", deck.locked && "cursor-default")}
          >
            <Card
              className={cn(
                "h-full border-0 shadow-(--shadow-card) transition",
                deck.locked ? "opacity-75" : "hover:-translate-y-0.5 hover:shadow-lg",
              )}
            >
              <CardContent className="flex h-full flex-col gap-3 p-5">
                <div className="flex items-start justify-between">
                  <div className="grid h-12 w-12 place-items-center rounded-xl bg-muted text-primary">
                    {deck.locked ? (
                      <Lock className="h-5 w-5" />
                    ) : isNotebook ? (
                      <Bookmark className="h-5 w-5" />
                    ) : (
                      <BookOpen className="h-5 w-5" />
                    )}
                  </div>
                  {deck.dueCount > 0 && (
                    <Badge variant="destructive" className="text-[10px]">
                      {deck.dueCount} cần ôn
                    </Badge>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-display text-base font-semibold leading-tight group-hover:text-primary">
                    {deck.title}
                  </div>
                </div>
                {deck.description && (
                  <p className="line-clamp-2 text-xs text-muted-foreground">{deck.description}</p>
                )}
                {deck.locked ? (
                  <div className="mt-auto space-y-1 border-t pt-3 text-[11px] text-muted-foreground">
                    <div>{deck.wordCount} từ · mở sau khi bạn làm đề</div>
                    {deck.sourceTestTitle && (
                      <div className="font-medium text-foreground">Làm đề “{deck.sourceTestTitle}” để mở bộ này</div>
                    )}
                  </div>
                ) : (
                <div className="mt-auto space-y-2 border-t pt-3">
                  <Progress value={learnedPct} className="h-1" />
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-muted-foreground">
                      {deck.learnedCount}/{deck.wordCount} từ đã học · {deck.masteredCount} đã thuộc
                    </span>
                    <span className="flex items-center gap-1 text-[11px] font-medium text-primary">
                      {deck.learnedCount === 0 ? "Bắt đầu" : "Học tiếp"} <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
                )}
              </CardContent>
            </Card>
          </button>
        );
      })}
    </div>
  );
}
