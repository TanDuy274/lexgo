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
    <div className="space-y-6 animate-in fade-in duration-300">
      <Tabs defaultValue="words" className="w-full">
        <TabsList className="mb-6 h-10 border border-slate-200 bg-slate-50 p-1 shadow-sm">
          <TabsTrigger value="words" className="px-6 data-[state=active]:bg-white data-[state=active]:shadow-sm">
            Từ vựng (Words)
          </TabsTrigger>
          <TabsTrigger value="sets" className="px-6 data-[state=active]:bg-white data-[state=active]:shadow-sm">
            Bộ từ (Sets)
          </TabsTrigger>
          <TabsTrigger value="review" className="px-6 data-[state=active]:bg-white data-[state=active]:shadow-sm relative">
            Hàng đợi duyệt
            {!!pendingCount && (
              <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                {pendingCount}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="topics" className="px-6 data-[state=active]:bg-white data-[state=active]:shadow-sm">
            Chủ đề (Topics)
          </TabsTrigger>
        </TabsList>

        <TabsContent value="words" className="mt-0 outline-none">
          <VocabularyWordsTab onChanged={loadPendingCount} />
        </TabsContent>

        <TabsContent value="sets" className="mt-0 outline-none">
          <VocabularySetsTab />
        </TabsContent>

        <TabsContent value="review" className="mt-0 outline-none">
          <VocabularyReviewTab onChanged={loadPendingCount} />
        </TabsContent>

        <TabsContent value="topics" className="mt-0 outline-none">
          <VocabularyTopicsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
