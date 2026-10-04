'use client';

import { useCallback, useEffect, useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { fetchApi } from '@/lib/api';
import { VocabularyWordsTab } from '@/components/admin/content/vocabulary-words-tab';
import { VocabularySetsTab } from '@/components/admin/content/vocabulary-sets-tab';
import { VocabularyReviewTab } from '@/components/admin/content/vocabulary-review-tab';
import { VocabularyTopicsTab } from '@/components/admin/content/vocabulary-topics-tab';

export default function VocabularyPage() {
  const [pendingCount, setPendingCount] = useState<number | null>(null);

  const loadPendingCount = useCallback(() => {
    fetchApi('/content-svc/vocabulary?reviewStatus=pending&limit=1', { silent: true })
      .then((res) => setPendingCount(res?.meta?.total ?? 0))
      .catch(() => setPendingCount(null));
  }, []);

  useEffect(() => {
    loadPendingCount();
  }, [loadPendingCount]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-bold">Từ vựng</h1>
        <p className="text-sm text-muted-foreground">
          Kho từ chung, bộ từ của hệ thống và chủ đề. Học viên chỉ thấy từ đã duyệt.
        </p>
      </div>

      <Tabs defaultValue="words" className="gap-4">
        <TabsList>
          <TabsTrigger value="words">Từ vựng</TabsTrigger>
          <TabsTrigger value="review">
            Chờ duyệt
            {!!pendingCount && (
              <span className="rounded-md bg-warning/20 px-1.5 text-[11px] leading-4.5 font-semibold tabular-nums">
                {pendingCount}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="sets">Bộ từ</TabsTrigger>
          <TabsTrigger value="topics">Chủ đề</TabsTrigger>
        </TabsList>

        <TabsContent value="words">
          <VocabularyWordsTab onChanged={loadPendingCount} />
        </TabsContent>
        <TabsContent value="review">
          <VocabularyReviewTab onChanged={loadPendingCount} />
        </TabsContent>
        <TabsContent value="sets">
          <VocabularySetsTab />
        </TabsContent>
        <TabsContent value="topics">
          <VocabularyTopicsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
