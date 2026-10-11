"use client";

import { Suspense, useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { DeckBrowser } from "@/components/vocab/DeckBrowser";
import { DeckStudy } from "@/components/vocab/DeckStudy";
import { FlashcardSession } from "@/components/vocab/StudyModes";
import { fetchDueWords } from "@/lib/vocab-api";

type View = { kind: "browse" } | { kind: "deck"; id: string } | { kind: "review" };

export default function LibraryVocabPage() {
  return (
    <Suspense>
      <LibraryVocab />
    </Suspense>
  );
}

function LibraryVocab() {
  // ?deck=<id>: mở thẳng một bộ (vd. "Học từ vựng của đề này" ở trang kết quả); ?review=1: ôn từ đến hạn (AI Coach)
  const params = useSearchParams();
  const deck = params.get("deck");
  const [view, setView] = useState<View>(
    deck ? { kind: "deck", id: deck } : params.get("review") ? { kind: "review" } : { kind: "browse" },
  );
  // Tăng sau mỗi lần học / sửa bộ để trang danh sách tải lại số liệu khi quay về
  const [refreshKey, setRefreshKey] = useState(0);
  const bump = useCallback(() => setRefreshKey((k) => k + 1), []);
  const back = useCallback(() => setView({ kind: "browse" }), []);

  return (
    <AppShell>
      <div className="relative mx-auto max-w-350 space-y-6 p-4 sm:p-6 lg:p-8">
        {view.kind === "deck" ? (
          <DeckStudy deckId={view.id} onBack={back} onChanged={bump} />
        ) : view.kind === "review" ? (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="sm" onClick={back} className="gap-1.5">
                <ArrowLeft className="h-4 w-4" /> Bộ từ
              </Button>
              <div>
                <div className="font-display text-xl font-bold leading-tight">Ôn tập hôm nay</div>
                <div className="text-xs text-muted-foreground">Các từ đến hạn ôn trên tất cả các bộ</div>
              </div>
            </div>
            <FlashcardSession
              load={fetchDueWords}
              onFinished={bump}
              emptyState={
                <div className="mx-auto max-w-xl rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
                  Không còn từ nào đến hạn ôn. Quay lại sau nhé!
                </div>
              }
            />
          </div>
        ) : (
          <DeckBrowser
            onOpen={(id) => setView({ kind: "deck", id })}
            onReview={() => setView({ kind: "review" })}
            refreshKey={refreshKey}
          />
        )}
      </div>
    </AppShell>
  );
}
