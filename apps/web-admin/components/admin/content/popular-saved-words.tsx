'use client';

import { useEffect, useState } from 'react';
import { Plus, Users } from 'lucide-react';
import { fetchApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { VocabularyForm } from '@/components/admin/content/vocabulary-form';

type SavedWord = { key: string; word: string; learners: number; meaningVi?: string | null; exampleSentence?: string | null };

/**
 * Từ học viên tự lưu vào sổ từ (bôi đen khi làm bài) nhiều nhất mà kho chung chưa có:
 * gợi ý admin đưa vào kho (form điền sẵn từ, nghĩa, câu ví dụ học viên đã lưu).
 */
export function PopularSavedWords({ onAdded }: { onAdded?: () => void }) {
  const [words, setWords] = useState<SavedWord[] | null>(null);
  const [adding, setAdding] = useState<SavedWord | null>(null);

  const load = () =>
    fetchApi('/content-svc/vocabulary/admin/popular-saved?limit=12', { silent: true })
      .then((r) => setWords(Array.isArray(r) ? r : []))
      .catch(() => setWords([]));

  useEffect(() => {
    load();
  }, []);

  if (!words?.length) return null;

  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card px-4 py-3">
      <div className="flex items-baseline gap-2">
        <span className="text-sm font-semibold">Từ học viên hay lưu</span>
        <span className="text-xs text-muted-foreground">Học viên tự lưu vào sổ từ, kho chung chưa có. Bấm để thêm vào kho.</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {words.map((w) => (
          <Button
            key={w.key}
            variant="outline"
            size="sm"
            title={w.meaningVi ?? undefined}
            onClick={() => setAdding(w)}
          >
            <Plus />
            {w.word}
            <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground">
              <Users className="size-3" />
              {w.learners}
            </span>
          </Button>
        ))}
      </div>

      <VocabularyForm
        open={!!adding}
        onOpenChange={(o) => !o && setAdding(null)}
        initialData={
          adding
            ? { word: adding.word, meaningVi: adding.meaningVi ?? '', exampleSentence: adding.exampleSentence ?? '' }
            : undefined
        }
        onSuccess={() => {
          load();
          onAdded?.();
        }}
      />
    </div>
  );
}
