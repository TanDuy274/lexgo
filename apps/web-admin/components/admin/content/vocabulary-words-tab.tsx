'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Plus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { VocabularyTable, Vocabulary } from '@/components/admin/content/vocabulary-table';
import { AdminPagination } from '@/components/admin/content/shared/admin-pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { VocabularyForm } from '@/components/admin/content/vocabulary-form';
import { ConfirmModal } from '@/components/admin/content/shared/confirm-modal';

export function VocabularyWordsTab() {
  const [vocabulary, setVocabulary] = useState<Vocabulary[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<{ total: number; totalPages: number } | null>(null);
  const [topics, setTopics] = useState<any[]>([]);
  
  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('all');
  const [selectedReviewStatus, setSelectedReviewStatus] = useState<string>('all');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('all');
  const [selectedAudio, setSelectedAudio] = useState<string>('all');
  const [filterSearch, setFilterSearch] = useState<string>('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Vocabulary | undefined>(undefined);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    fetchApi('/content-svc/taxonomy/vocab-topics').then(res => {
      setTopics(Array.isArray(res) ? res : res.data || []);
    }).catch(console.error);
  }, []);

  useEffect(() => {
    loadData(page);
  }, [page, selectedTopic, selectedDifficulty, selectedReviewStatus, selectedLanguage, selectedAudio, filterSearch]);

  const loadData = async (pageNum: number) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(pageNum), limit: '20' });
      if (selectedTopic !== 'all') params.append('topicId', selectedTopic);
      if (selectedDifficulty !== 'all') params.append('difficulty', selectedDifficulty);
      if (selectedReviewStatus !== 'all') params.append('reviewStatus', selectedReviewStatus);
      if (selectedLanguage !== 'all') params.append('language', selectedLanguage);
      if (selectedAudio === 'missing') params.append('missingAudio', 'true');
      if (filterSearch.trim()) params.append('search', filterSearch.trim());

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
    setEditingItem(undefined);
    setFormOpen(true);
  };

  const handleEdit = (item: Vocabulary) => {
    setEditingItem(item);
    setFormOpen(true);
  };

  const handleDelete = (id: string) => {
    setDeletingId(id);
  };

  const executeDelete = async () => {
    if (!deletingId) return;
    try {
      await fetchApi(`/content-svc/vocabulary/${deletingId}`, { method: 'DELETE' });
      loadData(page);
    } catch (error) {
      console.error(error);
      alert('Không thể xóa từ vựng này.');
    } finally {
      setDeletingId(null);
    }
  };

  const totalCount = meta?.total ?? vocabulary.length;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Vocabulary Words</h2>
          <p className="mt-1 text-sm text-slate-500">{totalCount} từ vựng</p>
        </div>
        <Button onClick={handleAddContent} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer h-9 px-4 text-sm rounded-lg">
          <Plus className="mr-1.5 h-4 w-4" /> Thêm từ
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-transparent pb-2">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">Topic</span>
            <Select value={selectedTopic} onValueChange={(v) => { setSelectedTopic(v || 'all'); setPage(1); }}>
              <SelectTrigger className="w-32 h-9 text-sm bg-white border-slate-200 cursor-pointer shadow-sm rounded-md">
                <SelectValue placeholder="Tất cả">
                  {(val) => {
                    if (!val || val === 'all') return 'Tất cả';
                    const topic = topics.find(t => String(t.id) === String(val));
                    return topic ? topic.name : val;
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                {topics.map((t) => (
                  <SelectItem key={t.id} value={String(t.id)}>{t.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">Trạng thái duyệt</span>
            <Select value={selectedReviewStatus} onValueChange={(v) => { setSelectedReviewStatus(v || 'all'); setPage(1); }}>
              <SelectTrigger className="w-32 h-9 text-sm bg-white border-slate-200 cursor-pointer shadow-sm rounded-md">
                <SelectValue placeholder="Tất cả">
                  {(val) => {
                    const labels: Record<string, string> = {
                      all: 'Tất cả', pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối'
                    };
                    return val ? labels[val as string] || val : 'Tất cả';
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                <SelectItem value="pending">Chờ duyệt</SelectItem>
                <SelectItem value="approved">Đã duyệt</SelectItem>
                <SelectItem value="rejected">Từ chối</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">Audio</span>
            <Select value={selectedAudio} onValueChange={(v) => { setSelectedAudio(v || 'all'); setPage(1); }}>
              <SelectTrigger className="w-32 h-9 text-sm bg-white border-slate-200 cursor-pointer shadow-sm rounded-md">
                <SelectValue placeholder="Tất cả">
                  {(val) => {
                    const labels: Record<string, string> = {
                      all: 'Tất cả', missing: 'Thiếu Audio'
                    };
                    return val ? labels[val as string] || val : 'Tất cả';
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                <SelectItem value="missing">Thiếu Audio</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">Độ khó</span>
            <Select value={selectedDifficulty} onValueChange={(v) => { setSelectedDifficulty(v || 'all'); setPage(1); }}>
              <SelectTrigger className="w-24 h-9 text-sm bg-white border-slate-200 cursor-pointer shadow-sm rounded-md">
                <SelectValue placeholder="Tất cả">
                  {(val) => {
                    const labels: Record<string, string> = {
                      all: 'Tất cả', easy: 'Dễ', medium: 'Vừa', hard: 'Khó'
                    };
                    return val ? labels[val as string] || val : 'Tất cả';
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                <SelectItem value="easy">Dễ</SelectItem>
                <SelectItem value="medium">Vừa</SelectItem>
                <SelectItem value="hard">Khó</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                type="search"
                placeholder="Tìm kiếm từ vựng..."
                className="pl-8 h-9 text-sm bg-white shadow-sm w-full"
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
              />
            </div>

            {(selectedTopic !== 'all' || selectedReviewStatus !== 'all' || selectedAudio !== 'all' || selectedDifficulty !== 'all' || filterSearch) && (
              <Button 
                variant="ghost" 
                size="sm"
                onClick={() => {
                  setSelectedTopic('all');
                  setSelectedReviewStatus('all');
                  setSelectedAudio('all');
                  setSelectedDifficulty('all');
                  setSelectedLanguage('all');
                  setFilterSearch('');
                  setPage(1);
                }}
                className="text-sm text-slate-500 hover:text-slate-800 h-9 px-3"
              >
                Clear
              </Button>
            )}
          </div>
        </div>
      </div>

      <VocabularyTable 
        vocabulary={vocabulary} 
        loading={loading} 
        onEdit={handleEdit} 
        onDelete={handleDelete} 
      />
      <AdminPagination page={page} totalPages={meta?.totalPages ?? 1} onPageChange={setPage} />

      <VocabularyForm
        open={formOpen}
        onOpenChange={setFormOpen}
        initialData={editingItem}
        onSuccess={() => loadData(page)}
      />

      <ConfirmModal
        open={!!deletingId}
        onOpenChange={(open) => { if (!open) setDeletingId(null); }}
        title="Xác nhận xóa"
        description="Bạn có chắc chắn muốn xóa từ vựng này không? Hành động này không thể hoàn tác."
        onConfirm={executeDelete}
      />
    </div>
  );
}
