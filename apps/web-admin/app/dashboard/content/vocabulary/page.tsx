'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VocabularyTable, Vocabulary } from '@/components/admin/content/vocabulary-table';
import { AdminPagination } from '@/components/admin/content/admin-pagination';

export default function VocabularyPage() {
  const [vocabulary, setVocabulary] = useState<Vocabulary[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<{ total: number; totalPages: number } | null>(null);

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

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Vocabulary Management</h2>
          <p className="mt-1 text-sm text-muted-foreground">Manage common vocabulary sets and lists.</p>
        </div>
        <Button onClick={handleAddContent}>
          <Plus className="mr-2 h-4 w-4" />
          Create Vocabulary Set
        </Button>
      </div>

      <VocabularyTable vocabulary={vocabulary} loading={loading} />
      <AdminPagination page={page} totalPages={meta?.totalPages ?? 1} onPageChange={setPage} />
    </div>
  );
}