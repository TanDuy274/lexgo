'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Check, X, Pencil, Volume2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { AdminPagination } from '@/components/admin/content/shared/admin-pagination';
import { Vocabulary, playAudio } from '@/components/admin/content/vocabulary-table';
import { VocabularyForm } from '@/components/admin/content/vocabulary-form';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type ReviewStatus = 'approved' | 'rejected';

/**
 * Hàng đợi duyệt: từ AI sinh hoặc content manager thêm. Từ chỉ hiện cho học viên sau khi duyệt.
 * Sửa trước khi duyệt bằng nút bút chì; chọn nhiều dòng để duyệt / từ chối hàng loạt.
 */
export function VocabularyReviewTab({ onChanged }: { onChanged?: () => void }) {
  const [vocabulary, setVocabulary] = useState<Vocabulary[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<{ total: number; totalPages: number } | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [editingItem, setEditingItem] = useState<Vocabulary | undefined>(undefined);

  useEffect(() => {
    loadData(page);
  }, [page]);

  const loadData = async (pageNum: number) => {
    setLoading(true);
    setSelectedIds([]);
    try {
      const params = new URLSearchParams({ page: String(pageNum), limit: '20', reviewStatus: 'pending' });
      const res = await fetchApi(`/content-svc/vocabulary?${params.toString()}`);
      // Duyệt hết trang cuối thì lùi một trang
      if ((res.data || []).length === 0 && pageNum > 1) {
        setPage(pageNum - 1);
        return;
      }
      setVocabulary(res.data || []);
      setMeta({ total: res.meta?.total ?? 0, totalPages: res.meta?.totalPages || 1 });
    } catch (error) {
      console.error('Failed to load pending vocabulary', error);
    } finally {
      setLoading(false);
    }
  };

  const refresh = () => {
    loadData(page);
    onChanged?.();
  };

  const review = async (ids: string[], status: ReviewStatus) => {
    if (ids.length === 0) return;
    setBusy(true);
    try {
      if (ids.length === 1) {
        await fetchApi(`/content-svc/vocabulary/${ids[0]}/review`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        });
      } else {
        await fetchApi('/content-svc/vocabulary/review/bulk', {
          method: 'PATCH',
          body: JSON.stringify({ ids, status }),
        });
      }
      toast.success(`Đã ${status === 'approved' ? 'duyệt' : 'từ chối'} ${ids.length} từ`);
      refresh();
    } catch (error) {
      console.error(error);
    } finally {
      setBusy(false);
    }
  };

  const allSelected = vocabulary.length > 0 && selectedIds.length === vocabulary.length;
  const toggle = (id: string, checked: boolean) =>
    setSelectedIds((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));

  const totalCount = meta?.total ?? vocabulary.length;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Hàng đợi duyệt</h2>
          <p className="mt-1 text-sm text-slate-500">
            {totalCount} từ đang chờ duyệt. Học viên chỉ thấy từ đã duyệt.
          </p>
        </div>
        {selectedIds.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-600">Đã chọn {selectedIds.length}</span>
            <Button
              size="sm"
              disabled={busy}
              className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={() => review(selectedIds, 'approved')}
            >
              <Check className="h-3.5 w-3.5 mr-1" /> Duyệt
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              className="h-8 text-red-700 border-red-200 hover:bg-red-50"
              onClick={() => review(selectedIds, 'rejected')}
            >
              <X className="h-3.5 w-3.5 mr-1" /> Từ chối
            </Button>
          </div>
        )}
      </div>

      <div className="bg-white border-y sm:border sm:rounded-lg border-slate-200 overflow-x-auto">
        <Table className="w-full text-sm">
          <TableHeader className="bg-white border-b border-slate-200">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-10 px-4 py-3 h-auto">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(c) => setSelectedIds(c ? vocabulary.map((v) => v.id) : [])}
                  className="border-slate-300"
                />
              </TableHead>
              <TableHead className="w-[22%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">Từ vựng</TableHead>
              <TableHead className="w-[30%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">Nghĩa</TableHead>
              <TableHead className="w-[28%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">Ví dụ</TableHead>
              <TableHead className="text-right font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto px-4">Hành động</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={5} className="h-32 text-center text-slate-500">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" />
                    <span className="text-sm">Đang tải...</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : vocabulary.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-48 text-center text-slate-400">
                  Không có từ vựng nào cần duyệt.
                </TableCell>
              </TableRow>
            ) : (
              vocabulary.map((item: any) => (
                <TableRow key={item.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors align-top">
                  <TableCell className="px-4 py-3">
                    <Checkbox
                      checked={selectedIds.includes(item.id)}
                      onCheckedChange={(c) => toggle(item.id, !!c)}
                      className="border-slate-300"
                    />
                  </TableCell>
                  <TableCell className="py-3">
                    <div className="flex items-center gap-1.5 font-medium text-slate-800">
                      {item.word}
                      {item.audioUrl && (
                        <button
                          type="button"
                          title="Nghe phát âm"
                          onClick={() => playAudio(item.audioUrl)}
                          className="text-slate-400 hover:text-indigo-600"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 font-mono">
                      {item.partOfSpeech || '—'} · {item.pronunciation || '/-/'}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {item.difficulty && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold bg-indigo-50 text-indigo-600 border border-indigo-100">
                          {item.difficulty}
                        </span>
                      )}
                      {item.topic?.name && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          {item.topic.name}
                        </span>
                      )}
                      {item.isAiGenerated && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-50 text-purple-700">AI</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="py-3 text-slate-700">
                    <div>{item.meaningVi || <span className="text-red-500">Thiếu nghĩa tiếng Việt</span>}</div>
                    {item.meaningEn && <div className="mt-0.5 text-xs text-slate-500">{item.meaningEn}</div>}
                  </TableCell>
                  <TableCell className="py-3 text-xs italic text-slate-600">
                    {item.exampleSentence || <span className="not-italic text-slate-400">—</span>}
                  </TableCell>
                  <TableCell className="py-3 px-4 text-right">
                    <div className="flex justify-end gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Sửa trước khi duyệt"
                        className="h-7 w-7 p-0 text-slate-500 hover:text-slate-800"
                        onClick={() => setEditingItem(item)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        className="h-7 px-2 text-xs bg-green-50 text-green-700 border-green-200 hover:bg-green-100 hover:text-green-800"
                        onClick={() => review([item.id], 'approved')}
                      >
                        <Check className="h-3 w-3 mr-1" /> Duyệt
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        className="h-7 px-2 text-xs bg-red-50 text-red-700 border-red-200 hover:bg-red-100 hover:text-red-800"
                        onClick={() => review([item.id], 'rejected')}
                      >
                        <X className="h-3 w-3 mr-1" /> Từ chối
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <AdminPagination page={page} totalPages={meta?.totalPages ?? 1} onPageChange={setPage} />

      <VocabularyForm
        open={!!editingItem}
        onOpenChange={(o) => !o && setEditingItem(undefined)}
        initialData={editingItem}
        onSuccess={() => {
          loadData(page);
          onChanged?.();
        }}
      />
    </div>
  );
}
