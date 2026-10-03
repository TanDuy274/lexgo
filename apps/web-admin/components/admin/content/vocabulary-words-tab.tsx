'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Plus, Search, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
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
import { VocabularySheet } from '@/components/admin/content/vocabulary-sheet';
import { ConfirmModal } from '@/components/admin/content/shared/confirm-modal';
import { VocabularyGenerateModal } from '@/components/admin/content/vocabulary-generate-modal';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { toast } from 'sonner';

export function VocabularyWordsTab({ onChanged }: { onChanged?: () => void }) {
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
  const [selectedPartOfSpeech, setSelectedPartOfSpeech] = useState<string>('all');
  const [searchInput, setSearchInput] = useState<string>('');
  const [filterSearch, setFilterSearch] = useState<string>('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Vocabulary | undefined>(undefined);
  const [viewingItem, setViewingItem] = useState<Vocabulary | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [addToSetModalOpen, setAddToSetModalOpen] = useState(false);
  const [availableSets, setAvailableSets] = useState<any[]>([]);
  const [selectedSetId, setSelectedSetId] = useState<string>('');
  const [isAddingToSet, setIsAddingToSet] = useState(false);

  const [generateModalOpen, setGenerateModalOpen] = useState(false);

  useEffect(() => {
    fetchApi('/content-svc/taxonomy/vocab-topics').then(res => {
      setTopics(Array.isArray(res) ? res : res.data || []);
    }).catch(console.error);

    // Chỉ bộ hệ thống: bộ cá nhân của tài khoản admin không phải nội dung cho học viên
    fetchApi('/content-svc/vocabulary-sets?creatorMode=system').then(res => {
      setAvailableSets(Array.isArray(res) ? res : res.data || []);
    }).catch(console.error);
  }, []);

  const loadData = async (pageNum: number) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(pageNum), limit: '20' });
      if (selectedTopic !== 'all') params.append('topicId', selectedTopic);
      if (selectedDifficulty !== 'all') params.append('difficulty', selectedDifficulty);
      if (selectedReviewStatus !== 'all') params.append('reviewStatus', selectedReviewStatus);
      if (selectedLanguage !== 'all') params.append('language', selectedLanguage);
      if (selectedAudio === 'missing') params.append('missingAudio', 'true');
      if (selectedPartOfSpeech !== 'all') params.append('partOfSpeech', selectedPartOfSpeech);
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

  // Gõ xong 300ms mới tìm, và quay về trang 1
  useEffect(() => {
    const t = setTimeout(() => {
      if (searchInput !== filterSearch) {
        setFilterSearch(searchInput);
        setPage(1);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, filterSearch]);

  useEffect(() => {
    loadData(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, selectedTopic, selectedDifficulty, selectedReviewStatus, selectedLanguage, selectedAudio, selectedPartOfSpeech, filterSearch]);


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
      onChanged?.();
    } catch (error) {
      console.error(error);
    } finally {
      setDeletingId(null);
    }
  };

  const handleReview = async (id: string, action: 'approved' | 'rejected') => {
    try {
      await fetchApi(`/content-svc/vocabulary/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status: action }),
      });
      toast.success(`Đã ${action === 'approved' ? 'duyệt' : 'từ chối'} từ vựng thành công.`);
      loadData(page);
      onChanged?.();
    } catch (error) {
      console.error(error);
    }
  };

  const handleSelectWord = (id: string, checked: boolean) => {
    setSelectedIds(prev => 
      checked ? [...prev, id] : prev.filter(selectedId => selectedId !== id)
    );
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(vocabulary.map(v => v.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleAddToSet = async () => {
    if (!selectedSetId || selectedIds.length === 0) return;
    setIsAddingToSet(true);
    try {
      await fetchApi(`/content-svc/vocabulary-sets/${selectedSetId}/words`, {
        method: 'POST',
        body: JSON.stringify({ vocabularyIds: selectedIds }),
      });
      setAddToSetModalOpen(false);
      setSelectedIds([]);
      setSelectedSetId('');
      toast.success(`Đã thêm ${selectedIds.length} từ vựng vào bộ`);
    } catch (error) {
      // Lỗi (vd. có từ chưa duyệt) đã hiện toast từ fetchApi
      console.error(error);
    } finally {
      setIsAddingToSet(false);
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
        <div className="flex gap-2">
          <Button onClick={() => setGenerateModalOpen(true)} className="bg-purple-600 hover:bg-purple-700 text-white shadow-sm cursor-pointer h-9 px-4 text-sm rounded-lg flex items-center gap-1.5">
            <Sparkles className="h-4 w-4" /> Sinh từ thông minh
          </Button>
          <Button onClick={handleAddContent} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer h-9 px-4 text-sm rounded-lg">
            <Plus className="mr-1.5 h-4 w-4" /> Thêm từ
          </Button>
        </div>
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
                    return val && val !== 'all' ? val as string : 'Tất cả';
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                <SelectItem value="A1">A1</SelectItem>
                <SelectItem value="A2">A2</SelectItem>
                <SelectItem value="B1">B1</SelectItem>
                <SelectItem value="B2">B2</SelectItem>
                <SelectItem value="C1">C1</SelectItem>
                <SelectItem value="C2">C2</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">Từ loại</span>
            <Select value={selectedPartOfSpeech} onValueChange={(v) => { setSelectedPartOfSpeech(v || 'all'); setPage(1); }}>
              <SelectTrigger className="w-24 h-9 text-sm bg-white border-slate-200 cursor-pointer shadow-sm rounded-md">
                <SelectValue placeholder="Tất cả">
                  {(val) => {
                    const labels: Record<string, string> = {
                      all: 'Tất cả', noun: 'Danh từ', verb: 'Động từ', adj: 'Tính từ', adv: 'Trạng từ', prep: 'Giới từ', conj: 'Liên từ', pron: 'Đại từ'
                    };
                    return val ? labels[val as string] || val : 'Tất cả';
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                <SelectItem value="noun">Danh từ</SelectItem>
                <SelectItem value="verb">Động từ</SelectItem>
                <SelectItem value="adj">Tính từ</SelectItem>
                <SelectItem value="adv">Trạng từ</SelectItem>
                <SelectItem value="prep">Giới từ</SelectItem>
                <SelectItem value="conj">Liên từ</SelectItem>
                <SelectItem value="pron">Đại từ</SelectItem>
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
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>

            {(selectedTopic !== 'all' || selectedReviewStatus !== 'all' || selectedAudio !== 'all' || selectedDifficulty !== 'all' || selectedPartOfSpeech !== 'all' || filterSearch) && (
              <Button 
                variant="ghost" 
                size="sm"
                onClick={() => {
                  setSelectedTopic('all');
                  setSelectedReviewStatus('all');
                  setSelectedAudio('all');
                  setSelectedDifficulty('all');
                  setSelectedPartOfSpeech('all');
                  setSelectedLanguage('all');
                  setSearchInput('');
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

      {selectedIds.length > 0 && (
        <div className="bg-indigo-50 border border-indigo-100 rounded-lg p-3 flex items-center justify-between animate-in slide-in-from-top-2">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-indigo-800">
              Đã chọn <strong>{selectedIds.length}</strong> từ vựng
            </span>
          </div>
          <div className="flex gap-2">
            <Button 
              size="sm" 
              variant="outline" 
              onClick={() => setSelectedIds([])}
              className="h-8 text-slate-600 border-slate-300 hover:bg-slate-100"
            >
              Hủy bỏ
            </Button>
            <Button 
              size="sm" 
              onClick={() => setAddToSetModalOpen(true)}
              className="h-8 bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Thêm vào bộ từ vựng
            </Button>
          </div>
        </div>
      )}

      <VocabularyTable 
        vocabulary={vocabulary} 
        loading={loading} 
        onEdit={handleEdit} 
        onDelete={handleDelete} 
        selectedIds={selectedIds}
        onSelect={handleSelectWord}
        onSelectAll={handleSelectAll}
        onView={setViewingItem}
        onReview={handleReview}
      />
      <AdminPagination page={page} totalPages={meta?.totalPages ?? 1} onPageChange={setPage} />

      <VocabularyForm
        open={formOpen}
        onOpenChange={setFormOpen}
        initialData={editingItem}
        onSuccess={() => {
          loadData(page);
          onChanged?.();
        }}
      />

      <VocabularyGenerateModal
        open={generateModalOpen}
        onOpenChange={setGenerateModalOpen}
        onSuccess={() => {
          loadData(1);
          onChanged?.();
        }}
      />

      <VocabularySheet
        open={!!viewingItem}
        onOpenChange={(open) => !open && setViewingItem(null)}
        item={viewingItem}
      />

      <ConfirmModal
        open={!!deletingId}
        onOpenChange={(open) => { if (!open) setDeletingId(null); }}
        title="Xác nhận xóa"
        description="Bạn có chắc chắn muốn xóa từ vựng này không? Hành động này không thể hoàn tác."
        onConfirm={executeDelete}
      />

      <Dialog open={addToSetModalOpen} onOpenChange={setAddToSetModalOpen}>
        <DialogContent className="sm:max-w-md w-full bg-white p-0 overflow-hidden rounded-xl border-slate-200">
          <DialogHeader className="px-6 py-4 border-b border-slate-100 bg-slate-50/50">
            <DialogTitle className="text-xl font-semibold text-slate-800">
              Thêm vào Bộ từ vựng
            </DialogTitle>
            <DialogDescription className="text-slate-500 text-sm mt-1">
              Thêm {selectedIds.length} từ vựng đã chọn vào một bộ của hệ thống. Chỉ thêm được từ đã duyệt.
            </DialogDescription>
          </DialogHeader>

          <div className="px-6 py-5 space-y-4">
            <div className="space-y-2">
              <span className="text-sm font-medium text-slate-700">Chọn bộ từ vựng <span className="text-red-500">*</span></span>
              <Select value={selectedSetId} onValueChange={(v) => setSelectedSetId(v || '')}>
                <SelectTrigger className="w-full border-slate-200 focus:ring-indigo-500">
                  <SelectValue placeholder="-- Chọn bộ từ vựng --">
                    {(val) => {
                      if (!val) return '-- Chọn bộ từ vựng --';
                      const setObj = availableSets.find(s => String(s.id) === String(val));
                      return setObj ? setObj.name : val;
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {availableSets.map(s => (
                    <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter className="px-6 py-4 border-t border-slate-100 bg-slate-50/50">
            <Button 
              type="button" 
              variant="outline" 
              onClick={() => setAddToSetModalOpen(false)}
              className="border-slate-200 hover:bg-slate-100 text-slate-600"
            >
              Hủy
            </Button>
            <Button 
              type="button" 
              onClick={handleAddToSet}
              disabled={isAddingToSet || !selectedSetId}
              className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm px-6"
            >
              {isAddingToSet ? 'Đang thêm...' : 'Xác nhận Thêm'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
