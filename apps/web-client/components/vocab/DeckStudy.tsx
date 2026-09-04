"use client";

import { ArrowLeft, Layers, ListChecks, Keyboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { VocabDeck } from "@/lib/vocab-data";
import { FlashcardMode, QuizMode, TypingMode } from "./StudyModes";

export function DeckStudy({ deck, onBack }: { deck: VocabDeck; onBack: () => void }) {
  const hasWords = deck.words && deck.words.length > 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack} className="gap-1.5">
          <ArrowLeft className="h-4 w-4" /> Bộ từ
        </Button>
        <div className="min-w-0">
          <div className="font-display text-xl font-bold leading-tight">
            {deck.title}
          </div>
          <div className="text-xs text-muted-foreground">
            {deck.topic} · {deck.words?.length || 0} từ
          </div>
        </div>
      </div>

      {!hasWords ? (
        <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground mt-8">
          Bộ từ này chưa có từ vựng nào.
        </div>
      ) : (
        <Tabs defaultValue="flashcard" className="space-y-5">
        <TabsList className="h-11 rounded-xl bg-muted/60 p-1">
          <TabsTrigger
            value="flashcard"
            className="rounded-lg px-4 text-sm data-[state=active]:shadow-sm"
          >
            <Layers className="mr-2 h-4 w-4" /> Flashcard
          </TabsTrigger>
          <TabsTrigger
            value="quiz"
            className="rounded-lg px-4 text-sm data-[state=active]:shadow-sm"
          >
            <ListChecks className="mr-2 h-4 w-4" /> Trắc nghiệm
          </TabsTrigger>
          <TabsTrigger
            value="typing"
            className="rounded-lg px-4 text-sm data-[state=active]:shadow-sm"
          >
            <Keyboard className="mr-2 h-4 w-4" /> Gõ từ
          </TabsTrigger>
        </TabsList>

        <TabsContent value="flashcard" className="mt-0">
          <FlashcardMode deck={deck} />
        </TabsContent>
        <TabsContent value="quiz" className="mt-0">
          <QuizMode deck={deck} />
        </TabsContent>
        <TabsContent value="typing" className="mt-0">
          <TypingMode deck={deck} />
        </TabsContent>
      </Tabs>
      )}
    </div>
  );
}
