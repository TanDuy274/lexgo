'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Check, CheckCheck, Pencil, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState, RowsSkeleton } from '@/components/lexgo/empty-state';
import { AdminPagination } from '@/components/admin/content/shared/admin-pagination';
import { AudioButton, Vocabulary, WordCell, topicName } from '@/components/admin/content/vocabulary-table';
import { VocabularyForm } from '@/components/admin/content/vocabulary-form';
import { PopularSavedWords } from '@/components/admin/content/popular-saved-words';
import { cn } from '@/lib/utils';
import { useCurrentUser } from '@/lib/current-user';
import { can } from '@/lib/permissions';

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
  // Duyệt / từ chối theo quyền vocabulary.review; không có quyền thì chỉ xem và sửa hàng đợi
  const canReview = can(useCurrentUser(), 'vocabulary.review');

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
    <div className="flex flex-col gap-4">
      <PopularSavedWords onAdded={refresh} />

      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2.5 text-sm">
          <span>
            <b className="tabular-nums">{totalCount}</b> từ đang chờ duyệt
          </span>
          <span className="text-muted-foreground">
            · Học viên chỉ thấy từ đã duyệt. Bấm bút chì để sửa trước khi duyệt.
            {!canReview && ' Vai trò của bạn chưa có quyền duyệt từ vựng.'}
          </span>
        </div>

        {canReview && selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b bg-primary/5 px-3 py-2">
            <span className="text-sm font-semibold">{selectedIds.length} từ đã chọn</span>
            <span className="mx-1 h-5 w-px bg-border" />
            <Button variant="outline" size="sm" disabled={busy} onClick={() => review(selectedIds, 'approved')}>
              <Check /> Duyệt
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => review(selectedIds, 'rejected')}>
              <X /> Từ chối
            </Button>
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setSelectedIds([])}>
              Bỏ chọn
            </Button>
          </div>
        )}

        {loading && vocabulary.length === 0 ? (
          <div className="p-4">
            <RowsSkeleton rows={6} />
          </div>
        ) : vocabulary.length === 0 ? (
          <div className="p-6">
            <EmptyState icon={CheckCheck} message="Không có từ nào cần duyệt." />
          </div>
        ) : (
          <div className={cn('overflow-x-auto transition-opacity', loading && 'opacity-60')}>
            <table className="w-full text-sm">
              <thead>
                <tr className="h-9 border-b bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
                  <th className="w-10 pl-3">
                    <Checkbox
                      aria-label="Chọn tất cả"
                      checked={allSelected}
                      indeterminate={!allSelected && selectedIds.length > 0}
                      onCheckedChange={(c) => setSelectedIds(c ? vocabulary.map((v) => v.id) : [])}
                    />
                  </th>
                  <th className="w-56 px-2">Từ</th>
                  <th className="px-2">Nghĩa</th>
                  <th className="px-2">Ví dụ</th>
                  <th className="w-12 px-2">Audio</th>
                  <th className="w-56" />
                </tr>
              </thead>
              <tbody>
                {vocabulary.map((item) => (
                  <tr key={item.id} className="border-b align-top transition-colors last:border-0 hover:bg-muted/40">
                    <td className="py-3 pl-3">
                      <Checkbox
                        aria-label={`Chọn ${item.word}`}
                        checked={selectedIds.includes(item.id)}
                        onCheckedChange={(c) => toggle(item.id, !!c)}
                      />
                    </td>
                    <td className="px-2 py-2.5">
                      <WordCell item={item} />
                      <div className="mt-1 flex flex-wrap gap-1">
                        {item.difficulty && (
                          <Badge variant="outline" className="font-mono">
                            {item.difficulty}
                          </Badge>
                        )}
                        {topicName(item) && (
                          <Badge variant="outline" className="font-normal">
                            {topicName(item)}
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2.5">
                      <div>{item.meaningVi || <span className="text-destructive">Thiếu nghĩa tiếng Việt</span>}</div>
                      {item.meaningEn && <div className="mt-0.5 text-xs text-muted-foreground">{item.meaningEn}</div>}
                    </td>
                    <td className="px-2 py-2.5 text-xs italic">
                      {item.exampleSentence || <span className="text-muted-foreground not-italic">—</span>}
                    </td>
                    <td className="px-2 py-1.5">
                      <AudioButton url={item.audioUrl} />
                    </td>
                    <td className="py-1.5 pr-3">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Sửa trước khi duyệt"
                          title="Sửa trước khi duyệt"
                          onClick={() => setEditingItem(item)}
                        >
                          <Pencil />
                        </Button>
                        {canReview && (
                          <>
                            <Button variant="outline" size="sm" disabled={busy} onClick={() => review([item.id], 'approved')}>
                              <Check /> Duyệt
                            </Button>
                            <Button variant="ghost" size="sm" disabled={busy} onClick={() => review([item.id], 'rejected')}>
                              <X /> Từ chối
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
