"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { DeckStudy } from "@/components/vocab/DeckStudy";
import { topicDecks, myDecks } from "@/lib/vocab-data";

export default function PracticeVocabPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();

  // Find deck by ID
  const deck =
    topicDecks.find((d) => d.id === id) ||
    myDecks.find((d) => d.id === id) ||
    topicDecks[0];

  return (
    <AppShell>
      <div className="mx-auto max-w-350 space-y-6 p-4 sm:p-6 lg:p-8">
        <DeckStudy deck={deck} onBack={() => router.push("/")} />
      </div>
    </AppShell>
  );
}
