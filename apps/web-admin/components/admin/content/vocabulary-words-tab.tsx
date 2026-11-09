'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { useCurrentUser } from '@/lib/current-user';
import { can } from '@/lib/permissions';
import { Plus, Search, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { VocabularyTable, Vocabulary, POS_OPTIONS } from '@/components/admin/content/vocabulary-table';
import { ALL_LEVELS, VOCAB_LANGUAGES, languageOf } from '@/components/admin/content/vocab-languages';
import { AdminPagination } from '@/components/admin/content/shared/admin-pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { FilterMenu } from '@/components/admin/filter-menu';
import { StatItem } from '@/components/admin/stat-item';
import { VocabularyForm } from '@/components/admin/content/vocabulary-form';
import { VocabularySheet } from '@/components/admin/content/vocabulary-sheet';
import { ConfirmModal } from '@/components/admin/content/shared/confirm-modal';
import { VocabularyGenerateModal } from '@/components/admin/content/vocabulary-generate-modal';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { toast } from 'sonner';

type Named = { id: number | string; name: string };

const REVIEW_OPTIONS: [string, string][] = [
  ['pending', 'Chờ duyệt'],
  ['approved', 'Đã duyệt'],
  ['rejected', 'Từ chối'],
];

export function VocabularyWordsTab({ onChanged }: { onChanged?: () => void }) {
  const [vocabulary, setVocabulary] = useState<Vocabulary[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<{ total: number; totalPages: number } | null>(null);
  const [topics, setTopics] = useState<Named[]>([]);

  // '' = không lọc
  const [selectedTopic, setSelectedTopic] = useState('');
  const [selectedDifficulty, setSelectedDifficulty] = useState('');
  const [selectedLanguage, setSelectedLanguage] = useState('');
  const [selectedReviewStatus, setSelectedReviewStatus] = useState('');
  const [selectedAudio, setSelectedAudio] = useState('');
  const [selectedPartOfSpeech, setSelectedPartOfSpeech] = useState('');
  // '' | example (thiếu ví dụ) | sets (chưa vào bộ nào); sắp: '' = A–Z, hard = hay quên nhất
  const [selectedMissing, setSelectedMissing] = useState('');
  const [sort, setSort] = useState('');
  const [stats, setStats] = useState<{
    total: number; pending: number; missingAudio: number; missingExample: number; notInSet: number; learners: number;
  } | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [filterSearch, setFilterSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Vocabulary | undefined>(undefined);
  const [viewingItem, setViewingItem] = useState<Vocabulary | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [addToSetModalOpen, setAddToSetModalOpen] = useState(false);
  const [availableSets, setAvailableSets] = useState<Named[]>([]);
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
    // Đổi trang / bộ lọc thì bỏ chọn: tránh thêm nhầm từ đã chọn ở trang khác vào bộ
    setSelectedIds([]);
    try {
      const params = new URLSearchParams({ page: String(pageNum), limit: '20' });
      if (selectedTopic) params.append('topicId', selectedTopic);
      if (selectedLanguage) params.append('language', selectedLanguage);
      if (selectedDifficulty) params.append('difficulty', selectedDifficulty);
      if (selectedReviewStatus) params.append('reviewStatus', selectedReviewStatus);
      if (selectedAudio === 'missing') params.append('missingAudio', 'true');
      if (selectedPartOfSpeech) params.append('partOfSpeech', selectedPartOfSpeech);
      if (filterSearch.trim()) params.append('search', filterSearch.trim());
      if (selectedMissing) params.append('missing', selectedMissing);
      if (sort) params.append('sort', sort);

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
    fetchApi('/content-svc/vocabulary/admin/stats', { silent: true }).then(setStats).catch(() => setStats(null));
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
  }, [page, selectedMissing, sort, selectedTopic, selectedLanguage, selectedDifficulty, selectedReviewStatus, selectedAudio, selectedPartOfSpeech, filterSearch]);

  const handleAddContent = () => {
    setEditingItem(undefined);
    setFormOpen(true);
  };

  const handleEdit = (item: Vocabulary) => {
    setEditingItem(item);
    setFormOpen(true);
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

  // Nút duyệt nhanh trên bảng theo quyền vocabulary.review
  const canReview = can(useCurrentUser(), 'vocabulary.review');

  const handleReview = async (id: string, action: 'approved' | 'rejected') => {
    try {
      await fetchApi(`/content-svc/vocabulary/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status: action }),
      });
      toast.success(`Đã ${action === 'approved' ? 'duyệt' : 'từ chối'} từ vựng.`);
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
    setSelectedIds(checked ? vocabulary.map(v => v.id) : []);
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

  const filterOn = !!(selectedMissing || selectedLanguage || selectedTopic || selectedReviewStatus || selectedAudio || selectedDifficulty || selectedPartOfSpeech || filterSearch);
  const clearFilters = () => {
    setSelectedMissing('');
    setSelectedLanguage('');
    setSelectedTopic('');
    setSelectedReviewStatus('');
    setSelectedAudio('');
    setSelectedDifficulty('');
    setSelectedPartOfSpeech('');
    setSearchInput('');
    setFilterSearch('');
    setPage(1);
  };
  const pick = (set: (v: string) => void) => (v: string | null) => {
    set(v ?? '');
    setPage(1);
  };
  const totalCount = meta?.total ?? vocabulary.length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={() => setGenerateModalOpen(true)}>
          <Sparkles className="text-secondary" /> Sinh từ bằng AI
        </Button>
        <Button onClick={handleAddContent}>
          <Plus /> Thêm từ
        </Button>
      </div>

      {/* Dải số liệu: bấm để lọc */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border bg-card px-4 py-2.5 text-sm">
        <StatItem value={stats?.total} label="từ" />
        <StatItem
          value={stats?.pending}
          label="chờ duyệt"
          warn
          active={selectedReviewStatus === 'pending'}
          onClick={() => pick(setSelectedReviewStatus)(selectedReviewStatus === 'pending' ? null : 'pending')}
        />
        <StatItem
          value={stats?.missingAudio}
          label="thiếu audio"
          warn
          active={selectedAudio === 'missing'}
          onClick={() => pick(setSelectedAudio)(selectedAudio === 'missing' ? null : 'missing')}
        />
        <StatItem
          value={stats?.missingExample}
          label="thiếu ví dụ"
          warn
          active={selectedMissing === 'example'}
          onClick={() => pick(setSelectedMissing)(selectedMissing === 'example' ? null : 'example')}
        />
        <StatItem
          value={stats?.notInSet}
          label="chưa vào bộ nào"
          warn
          active={selectedMissing === 'sets'}
          onClick={() => pick(setSelectedMissing)(selectedMissing === 'sets' ? null : 'sets')}
        />
        <span className="ml-auto">
          <StatItem value={stats?.learners} label="học viên đang học từ" />
        </span>
      </div>

      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
        {/* Tìm và lọc */}
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Tìm từ hoặc nghĩa…"
              className="h-8 pl-8"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <FilterMenu
            label="Ngôn ngữ"
            value={selectedLanguage}
            options={VOCAB_LANGUAGES.map((l) => [l.code, l.label])}
            onChange={(v) => {
              setSelectedLanguage(v ?? '');
              // cấp độ đang lọc không thuộc thang của ngôn ngữ mới thì bỏ
              if (v && selectedDifficulty && !languageOf(v).levels.includes(selectedDifficulty)) setSelectedDifficulty('');
              setPage(1);
            }}
          />
          <FilterMenu
            label="Chủ đề"
            value={selectedTopic}
            options={topics.map((t) => [String(t.id), t.name])}
            onChange={pick(setSelectedTopic)}
          />
          <FilterMenu label="Trạng thái" value={selectedReviewStatus} options={REVIEW_OPTIONS} onChange={pick(setSelectedReviewStatus)} />
          <FilterMenu
            label="Cấp độ"
            value={selectedDifficulty}
            options={(selectedLanguage ? languageOf(selectedLanguage).levels : ALL_LEVELS).map((c) => [c, c])}
            onChange={pick(setSelectedDifficulty)}
          />
          <FilterMenu
            label="Loại từ"
            value={selectedPartOfSpeech}
            options={POS_OPTIONS.map((p) => [p.value, p.label])}
            onChange={pick(setSelectedPartOfSpeech)}
          />
          <FilterMenu label="Audio" value={selectedAudio} options={[['missing', 'Thiếu audio']]} onChange={pick(setSelectedAudio)} />
          <FilterMenu
            label="Sắp xếp: A–Z"
            value={sort}
            options={[['hard', 'Hay quên nhất trước']]}
            onChange={pick(setSort)}
          />
          {filterOn && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X /> Xóa lọc
            </Button>
          )}
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">{totalCount} từ</span>
        </div>

        {/* Thao tác hàng loạt */}
        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b bg-primary/5 px-3 py-2">
            <span className="text-sm font-semibold">{selectedIds.length} từ đã chọn</span>
            <span className="mx-1 h-5 w-px bg-border" />
            <Button variant="outline" size="sm" onClick={() => setAddToSetModalOpen(true)}>
              <Plus /> Thêm vào bộ từ
            </Button>
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setSelectedIds([])}>
              Bỏ chọn
            </Button>
          </div>
        )}

        <VocabularyTable
          vocabulary={vocabulary}
          loading={loading}
          filtered={filterOn}
          onEdit={handleEdit}
          onDelete={setDeletingId}
          selectedIds={selectedIds}
          onSelect={handleSelectWord}
          onSelectAll={handleSelectAll}
          onView={setViewingItem}
          onReview={canReview ? handleReview : undefined}
        />
      </div>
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
        title="Xóa từ vựng?"
        description="Từ sẽ bị gỡ khỏi kho và khỏi các bộ từ. Không hoàn tác được."
        onConfirm={executeDelete}
      />

      <Dialog open={addToSetModalOpen} onOpenChange={setAddToSetModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Thêm vào bộ từ</DialogTitle>
            <DialogDescription>
              Thêm {selectedIds.length} từ đã chọn vào một bộ của hệ thống. Chỉ thêm được từ đã duyệt.
            </DialogDescription>
          </DialogHeader>

          <Select value={selectedSetId} onValueChange={(v) => setSelectedSetId(v || '')}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Chọn bộ từ">
                {(val) => {
                  if (!val) return 'Chọn bộ từ';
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

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAddToSetModalOpen(false)}>
              Hủy
            </Button>
            <Button type="button" onClick={handleAddToSet} disabled={isAddingToSet || !selectedSetId}>
              {isAddingToSet ? 'Đang thêm…' : 'Thêm vào bộ'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
