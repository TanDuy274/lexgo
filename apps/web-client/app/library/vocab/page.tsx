"use client";

import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { DeckBrowser } from "@/components/vocab/DeckBrowser";
import { DeckStudy } from "@/components/vocab/DeckStudy";
import type { VocabDeck } from "@/lib/vocab-data";
import { fetchVocabularySetById } from "@/lib/vocab-api";
import { Loader2 } from "lucide-react";

export default function LibraryVocabPage() {
  const [openDeck, setOpenDeck] = useState<VocabDeck | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleOpenDeck = async (deck: VocabDeck) => {
    setIsLoading(true);
    try {
      const fullDeck = await fetchVocabularySetById(deck.id);
      setOpenDeck(fullDeck);
    } catch (error) {
      console.error("Failed to load deck details", error);
      // Fallback in case of error, though it might not have words
      setOpenDeck(deck);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-350 space-y-6 p-4 sm:p-6 lg:p-8 relative">
        {isLoading && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/50 backdrop-blur-sm">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
          </div>
        )}
        
        {openDeck ? (
          <DeckStudy deck={openDeck} onBack={() => setOpenDeck(null)} />
        ) : (
          <DeckBrowser onOpen={handleOpenDeck} />
        )}
      </div>
    </AppShell>
  );
}
