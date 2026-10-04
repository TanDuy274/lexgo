'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState, RowsSkeleton } from '@/components/lexgo/empty-state';
import { ConfirmModal } from '@/components/admin/content/shared/confirm-modal';
import { VocabularyTopicForm } from '@/components/admin/content/vocabulary-topic-form';

export type VocabTopic = {
  id: number;
  code: string;
  name: string;
  language: string;
};

export function VocabularyTopicsTab() {
  const [topics, setTopics] = useState<VocabTopic[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<VocabTopic | undefined>(undefined);
  const [deleting, setDeleting] = useState<VocabTopic | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetchApi(`/content-svc/taxonomy/vocab-topics`);
      setTopics(Array.isArray(res) ? res : res.data || []);
    } catch (error) {
      console.error('Failed to load topics', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = () => {
    setEditingItem(undefined);
    setFormOpen(true);
  };

  const handleEdit = (item: VocabTopic) => {
    setEditingItem(item);
    setFormOpen(true);
  };

  const executeDelete = async () => {
    if (!deleting) return;
    try {
      await fetchApi(`/content-svc/taxonomy/vocab-topics/${deleting.id}`, { method: 'DELETE' });
      loadData();
    } catch (error) {
      // Lý do (vd. "Chủ đề đang có N từ vựng…") đã hiện toast từ fetchApi
      console.error(error);
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {topics.length} chủ đề từ vựng. Dùng để lọc từ, sinh từ bằng AI và gắn nhãn câu hỏi.
        </p>
        <Button onClick={handleAdd}>
          <Plus /> Thêm chủ đề
        </Button>
      </div>

      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
        {loading && topics.length === 0 ? (
          <div className="p-4">
            <RowsSkeleton rows={6} />
          </div>
        ) : topics.length === 0 ? (
          <div className="p-6">
            <EmptyState icon={Tags} message="Chưa có chủ đề nào." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="h-9 border-b bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
                  <th className="pl-4">Tên chủ đề</th>
                  <th className="w-[30%] px-2">Mã</th>
                  <th className="w-28 px-2">Ngôn ngữ</th>
                  <th className="w-24" />
                </tr>
              </thead>
              <tbody>
                {topics.map((item) => (
                  <tr key={item.id} className="border-b transition-colors last:border-0 hover:bg-muted/40">
                    <td className="py-2.5 pl-4 font-medium">{item.name}</td>
                    <td className="px-2 py-2.5 font-mono text-xs text-muted-foreground">{item.code}</td>
                    <td className="px-2 py-2.5 text-xs text-muted-foreground uppercase">{item.language}</td>
                    <td className="py-1.5 pr-3">
                      <div className="flex justify-end gap-0.5">
                        <Button variant="ghost" size="icon-sm" aria-label="Sửa chủ đề" title="Sửa" onClick={() => handleEdit(item)}>
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Xóa chủ đề"
                          title="Xóa"
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => setDeleting(item)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <VocabularyTopicForm
        open={formOpen}
        onOpenChange={setFormOpen}
        initialData={editingItem}
        onSuccess={loadData}
      />

      <ConfirmModal
        open={!!deleting}
        onOpenChange={(open) => { if (!open) setDeleting(null); }}
        title="Xóa chủ đề?"
        description={`Chỉ xóa được chủ đề chưa có từ vựng nào. Xóa "${deleting?.name ?? ''}"?`}
        onConfirm={executeDelete}
      />
    </div>
  );
}
