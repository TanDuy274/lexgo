'use client';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { VocabularyWordsTab } from '@/components/admin/content/vocabulary-words-tab';
import { VocabularySetsTab } from '@/components/admin/content/vocabulary-sets-tab';
import { VocabularyReviewTab } from '@/components/admin/content/vocabulary-review-tab';
import { VocabularyTopicsTab } from '@/components/admin/content/vocabulary-topics-tab';

export default function VocabularyPage() {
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
            {/* TODO: Add a badge here with pending count */}
          </TabsTrigger>
          <TabsTrigger value="topics" className="px-6 data-[state=active]:bg-white data-[state=active]:shadow-sm">
            Chủ đề (Topics)
          </TabsTrigger>
        </TabsList>
        
        <TabsContent value="words" className="mt-0 outline-none">
          <VocabularyWordsTab />
        </TabsContent>
        
        <TabsContent value="sets" className="mt-0 outline-none">
          <VocabularySetsTab />
        </TabsContent>

        <TabsContent value="review" className="mt-0 outline-none">
          <VocabularyReviewTab />
        </TabsContent>

        <TabsContent value="topics" className="mt-0 outline-none">
          <VocabularyTopicsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}