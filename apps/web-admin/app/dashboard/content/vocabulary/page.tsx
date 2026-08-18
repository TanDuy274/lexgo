'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VocabularyTable, Vocabulary } from '@/components/admin/content/vocabulary-table';
import { AdminPagination } from '@/components/admin/content/shared/admin-pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export default function VocabularyPage() {
  const [vocabulary, setVocabulary] = useState<Vocabulary[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<{ total: number; totalPages: number } | null>(null);
  
  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('all');

  useEffect(() => {
    loadData(page);
  }, [page]);

  const loadData = async (pageNum: number) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(pageNum), limit: '20' });
      const res = await fetchApi(`/content-svc/vocabulary?${params.toString()}`);
      if (res && res.meta) {
        setVocabulary(res.data || []);
        setMeta({ total: res.meta.total ?? 0, totalPages: res.meta.totalPages || 1 });
      } else {
        setVocabulary(Array.isArray(res) ? res : res.data || []);
        setMeta(null);
      }
    } catch (error) {
      console.error('Failed to load vocabulary', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddContent = () => {
    alert('Adding vocabulary set is under development.');
  };

  const totalCount = meta?.total ?? vocabulary.length;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Vocabulary</h2>
          <p className="mt-1 text-sm text-slate-500">{totalCount} từ - 6 vocab_topics</p>
        </div>
        <Button onClick={handleAddContent} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer h-9 px-4 text-sm rounded-lg">
          <Plus className="mr-1.5 h-4 w-4" /> Thêm từ
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-transparent pb-2">
        <div className="flex flex-wrap items-center gap-4">
          
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">Topic</span>
            <Select value={selectedTopic} onValueChange={(v) => { setSelectedTopic(v || 'all'); setPage(1); }}>
              <SelectTrigger className="w-44 h-9 text-sm bg-white border-slate-200 cursor-pointer shadow-sm rounded-md">
                <SelectValue placeholder="Tất cả" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                <SelectItem value="finance">Tài chính</SelectItem>
                <SelectItem value="business">Kinh doanh</SelectItem>
                <SelectItem value="travel">Du lịch</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">Độ khó</span>
            <Select value={selectedDifficulty} onValueChange={(v) => { setSelectedDifficulty(v || 'all'); setPage(1); }}>
              <SelectTrigger className="w-32 h-9 text-sm bg-white border-slate-200 cursor-pointer shadow-sm rounded-md">
                <SelectValue placeholder="Tất cả" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                <SelectItem value="easy">Dễ</SelectItem>
                <SelectItem value="medium">Vừa</SelectItem>
                <SelectItem value="hard">Khó</SelectItem>
              </SelectContent>
            </Select>
          </div>

        </div>
        
        <div className="text-sm text-slate-400 font-medium shrink-0">
          {totalCount} từ
        </div>
      </div>

      <VocabularyTable vocabulary={vocabulary} loading={loading} />
      <AdminPagination page={page} totalPages={meta?.totalPages ?? 1} onPageChange={setPage} />
    </div>
  );
}