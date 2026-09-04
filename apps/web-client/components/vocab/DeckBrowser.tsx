"use client";

import { useState, useEffect, useMemo } from "react";
import { BookOpen, Search, ChevronRight, Layers, Sparkles, Plus, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { type VocabDeck } from "@/lib/vocab-data";
import { fetchVocabularySets } from "@/lib/vocab-api";

export function DeckBrowser({ onOpen }: { onOpen: (d: VocabDeck) => void }) {
  const [q, setQ] = useState("");
  const [decks, setDecks] = useState<VocabDeck[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadDecks() {
      try {
        const allDecks = await fetchVocabularySets("all");
        setDecks(allDecks);
      } catch (error) {
        console.error("Failed to load decks", error);
      } finally {
        setIsLoading(false);
      }
    }
    loadDecks();
  }, []);

  const topicDecks = useMemo(() => decks.filter(d => d.createdBy === null), [decks]);
  const myDecks = useMemo(() => decks.filter(d => d.createdBy !== null), [decks]);

  return (
    <>
      <section className="relative overflow-hidden rounded-3xl bg-(image:--gradient-hero) p-6 text-primary-foreground shadow-(--shadow-elegant) sm:p-8">
        <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent/20 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <Badge className="mb-3 border-white/20 bg-white/10 text-primary-foreground backdrop-blur">
              <BookOpen className="mr-1 h-3 w-3" /> Vocab Lab
            </Badge>
            <h1 className="font-display text-3xl font-bold leading-tight sm:text-4xl">
              Từ vựng của tôi
            </h1>
            <p className="mt-2 max-w-xl text-sm text-primary-foreground/80 sm:text-base">
              Học theo <span className="font-semibold text-accent">chủ đề</span>{" "}
              hoặc bộ từ{" "}
              <span className="font-semibold text-accent">cá nhân</span> với 3
              chế độ: flashcard, trắc nghiệm và gõ từ.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              { l: "Chủ đề", v: topicDecks.length },
              { l: "Bộ của tôi", v: myDecks.length },
              { l: "Đã thuộc", v: 0 },
            ].map((k) => (
              <div
                key={k.l}
                className="rounded-xl border border-white/15 bg-white/5 p-3 backdrop-blur"
              >
                <div className="text-[10px] uppercase tracking-wider text-primary-foreground/60">
                  {k.l}
                </div>
                <div className="mt-0.5 font-display text-lg font-bold">
                  {isLoading ? "-" : k.v}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <Tabs defaultValue="topic" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
          <TabsList className="h-11 rounded-xl bg-muted/60 p-1">
            <TabsTrigger
              value="topic"
              className="rounded-lg px-4 text-sm data-[state=active]:shadow-sm"
            >
              <Layers className="mr-2 h-4 w-4" /> Từ vựng theo chủ đề
            </TabsTrigger>
            <TabsTrigger
              value="mine"
              className="rounded-lg px-4 text-sm data-[state=active]:shadow-sm"
            >
              <Sparkles className="mr-2 h-4 w-4" /> Từ vựng của tôi
            </TabsTrigger>
          </TabsList>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Tìm bộ từ, chủ đề…"
              className="h-10 pl-9"
            />
          </div>
        </div>

        <TabsContent value="topic" className="mt-0 min-h-[200px] relative">
          {isLoading ? (
            <div className="flex justify-center items-center h-48">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <DeckGrid decks={filterDecks(topicDecks, q)} onOpen={onOpen} />
          )}
        </TabsContent>

        <TabsContent value="mine" className="mt-0 space-y-3 min-h-[200px] relative">
          <div className="flex justify-end">
            <Button variant="outline" className="gap-1.5">
              <Plus className="h-4 w-4" /> Tạo bộ từ mới
            </Button>
          </div>
          {isLoading ? (
            <div className="flex justify-center items-center h-48">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <DeckGrid decks={filterDecks(myDecks, q)} onOpen={onOpen} />
          )}
        </TabsContent>
      </Tabs>
    </>
  );
}

function filterDecks(list: VocabDeck[], q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return list;
  return list.filter(
    (d) =>
      d.title.toLowerCase().includes(s) ||
      d.topic.toLowerCase().includes(s) ||
      d.description.toLowerCase().includes(s),
  );
}

function DeckGrid({
  decks,
  onOpen,
}: {
  decks: VocabDeck[];
  onOpen: (d: VocabDeck) => void;
}) {
  if (decks.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        Không có bộ từ phù hợp.
      </div>
    );
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {decks.map((deck) => (
        <button
          key={deck.id}
          onClick={() => onOpen(deck)}
          className="group text-left"
        >
          <Card className="h-full border-0 shadow-(--shadow-card) transition hover:-translate-y-0.5 hover:shadow-lg">
            <CardContent className="flex h-full flex-col gap-3 p-5">
              <div
                className={cn(
                  "grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br text-primary",
                  deck.color,
                )}
              >
                <BookOpen className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-base font-semibold leading-tight group-hover:text-primary">
                  {deck.title}
                </div>
                <div className="mt-0.5 truncate text-xs text-muted-foreground">
                  {deck.topic}
                </div>
              </div>
              <p className="line-clamp-2 text-xs text-muted-foreground">
                {deck.description}
              </p>
              <div className="mt-auto flex items-center justify-between border-t pt-3">
                <span className="text-[11px] text-muted-foreground">
                  {deck.words.length} từ
                </span>
                <span className="flex items-center gap-1 text-[11px] font-medium text-primary">
                  Học ngay <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </CardContent>
          </Card>
        </button>
      ))}
    </div>
  );
}
