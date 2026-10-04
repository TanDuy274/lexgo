'use client';

import { Fragment, useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { toast } from 'sonner';
import { BookOpen, EyeOff, Library, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState, RowsSkeleton } from '@/components/lexgo/empty-state';
import { MissingChip } from '@/components/admin/status';
import { ConfirmModal } from '@/components/admin/content/shared/confirm-modal';
import { SetStatus, VocabularySetForm, publishBlockers, type VocabSet } from '@/components/admin/content/vocabulary-set-form';
import { VocabularySetWordsManager } from '@/components/admin/content/vocabulary-set-words-manager';
import { languageLabel } from './vocab-languages';

export function VocabularySetsTab() {
  const [sets, setSets] = useState<VocabSet[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<VocabSet | undefined>(undefined);
  const [deleting, setDeleting] = useState<VocabSet | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [managerOpen, setManagerOpen] = useState(false);
  const [managingSetId, setManagingSetId] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetchApi('/content-svc/vocabulary-sets?creatorMode=system');
      setSets(Array.isArray(res) ? res : res.data || []);
    } catch (error) {
      console.error('Failed to load vocabulary sets', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddSet = () => {
    setEditingItem(undefined);
    setFormOpen(true);
  };

  const handleEdit = (item: VocabSet) => {
    setEditingItem(item);
    setFormOpen(true);
  };

  const setStatus = async (set: VocabSet, status: 'draft' | 'published') => {
    setBusyId(set.id);
    try {
      await fetchApi(`/content-svc/vocabulary-sets/${set.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(status === 'published' ? `Đã xuất bản "${set.name}"` : `Đã gỡ "${set.name}" về nháp`);
      loadData();
    } catch (error) {
      // Lý do (vd. còn từ chưa duyệt) đã hiện toast từ fetchApi
      console.error(error);
    } finally {
      setBusyId(null);
    }
  };

  const executeDelete = async () => {
    if (!deleting) return;
    try {
      await fetchApi(`/content-svc/vocabulary-sets/${deleting.id}`, { method: 'DELETE' });
      loadData();
    } catch (error) {
      // Lý do đã hiện toast từ fetchApi
      console.error(error);
    } finally {
      setDeleting(null);
    }
  };

  const handleManageWords = (id: string) => {
    setManagingSetId(id);
    setManagerOpen(true);
  };

  // Gom theo nhóm (API đã sắp theo nhóm → thứ tự → tên); bộ chưa nhóm xếp cuối
  const groups = [...new Set(sets.map((s) => s.groupName ?? ''))];
  const groupNames = groups.filter(Boolean);
  const drafts = sets.filter((s) => s.status !== 'published').length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Học viên chỉ thấy bộ đã xuất bản. Bộ xuất bản được khi mọi từ đã duyệt và có audio.
          {drafts > 0 && ` ${drafts} bộ đang nháp.`}
        </p>
        <Button onClick={handleAddSet}>
          <Plus /> Thêm bộ từ
        </Button>
      </div>

      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
        {loading && sets.length === 0 ? (
          <div className="p-4">
            <RowsSkeleton rows={4} />
          </div>
        ) : sets.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Library}
              message="Chưa có bộ từ nào."
              action={
                <Button variant="outline" onClick={handleAddSet}>
                  <Plus /> Thêm bộ từ
                </Button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="h-9 border-b bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
                  <th className="pl-4">Bộ từ</th>
                  <th className="w-32 px-2">Ngôn ngữ · cấp độ</th>
                  <th className="w-48 px-2">Từ</th>
                  <th className="w-24 px-2" title="Học viên đã học ít nhất 1 từ của bộ">Học viên</th>
                  <th className="w-32 px-2">Trạng thái</th>
                  <th className="w-72" />
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g || '_none'}>
                    {groups.length > 1 && (
                      <tr className="border-b bg-muted/30">
                        <td colSpan={6} className="px-4 py-1.5 text-xs font-semibold text-muted-foreground">
                          {g || 'Chưa nhóm'}
                        </td>
                      </tr>
                    )}
                    {sets
                      .filter((s) => (s.groupName ?? '') === g)
                      .map((set) => {
                        const blockers = publishBlockers(set);
                        const published = set.status === 'published';
                        return (
                          <tr key={set.id} className="border-b transition-colors last:border-0 hover:bg-muted/40">
                            <td className="py-2.5 pl-4">
                              <div className="font-medium">{set.name}</div>
                              {set.description && (
                                <div className="line-clamp-1 text-xs text-muted-foreground">{set.description}</div>
                              )}
                            </td>
                            <td className="px-2 py-2.5 text-xs text-muted-foreground">
                              {languageLabel(set.language)}
                              {set.level ? ` · ${set.level}` : ''}
                            </td>
                            <td className="px-2 py-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="tabular-nums">{set.wordCount ?? 0} từ</span>
                                {!!set.pendingCount && <MissingChip>{set.pendingCount} chờ duyệt</MissingChip>}
                                {!!set.missingAudioCount && <MissingChip>{set.missingAudioCount} thiếu audio</MissingChip>}
                              </div>
                            </td>
                            <td className="px-2 py-2.5 text-xs tabular-nums text-muted-foreground">
                              {set.learnerCount ? `${set.learnerCount} người` : '—'}
                            </td>
                            <td className="px-2 py-2.5">
                              <SetStatus status={set.status} />
                            </td>
                            <td className="py-1.5 pr-3">
                              <div className="flex justify-end gap-0.5">
                                <Button variant="outline" size="sm" onClick={() => handleManageWords(set.id)}>
                                  <BookOpen /> Quản lý từ
                                </Button>
                                {published ? (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={busyId === set.id}
                                    onClick={() => setStatus(set, 'draft')}
                                  >
                                    <EyeOff /> Gỡ xuống
                                  </Button>
                                ) : (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={busyId === set.id || blockers.length > 0}
                                    title={blockers.length ? `Chưa xuất bản được: ${blockers.join(', ')}` : undefined}
                                    onClick={() => setStatus(set, 'published')}
                                  >
                                    <Send /> Xuất bản
                                  </Button>
                                )}
                                <Button variant="ghost" size="icon-sm" aria-label="Sửa bộ từ" title="Sửa" onClick={() => handleEdit(set)}>
                                  <Pencil />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label="Xóa bộ từ"
                                  title="Xóa"
                                  className="text-muted-foreground hover:text-destructive"
                                  onClick={() => setDeleting(set)}
                                >
                                  <Trash2 />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <VocabularySetForm
        open={formOpen}
        onOpenChange={setFormOpen}
        initialData={editingItem}
        groups={groupNames}
        onSuccess={(saved) => {
          loadData();
          // Bộ mới tạo: mở luôn hộp thêm từ (bước tiếp theo)
          if (!editingItem && saved?.id) handleManageWords(saved.id);
        }}
      />

      <VocabularySetWordsManager
        open={managerOpen}
        onOpenChange={(o) => {
          setManagerOpen(o);
          // Thêm / bớt / duyệt từ trong hộp quản lý → cập nhật số liệu của bộ
          if (!o) loadData();
        }}
        setId={managingSetId}
      />

      <ConfirmModal
        open={!!deleting}
        onOpenChange={(open) => { if (!open) setDeleting(null); }}
        title="Xóa bộ từ?"
        description={`Bộ "${deleting?.name ?? ''}" sẽ không còn hiện cho học viên. Các từ trong bộ vẫn giữ trong kho.`}
        onConfirm={executeDelete}
      />
    </div>
  );
}
