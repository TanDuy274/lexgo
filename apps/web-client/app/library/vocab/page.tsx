"use client";

import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { DeckBrowser } from "@/components/vocab/DeckBrowser";
import { DeckStudy } from "@/components/vocab/DeckStudy";
import type { VocabDeck } from "@/lib/vocab-data";

export default function LibraryVocabPage() {
  const [openDeck, setOpenDeck] = useState<VocabDeck | null>(null);

  return (
    <AppShell>
      <div className="mx-auto max-w-350 space-y-6 p-4 sm:p-6 lg:p-8">
        {openDeck ? (
          <DeckStudy deck={openDeck} onBack={() => setOpenDeck(null)} />
        ) : (
          <DeckBrowser onOpen={setOpenDeck} />
        )}
      </div>
    </AppShell>
  );
}
