'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Plus, Edit, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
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

  const handleDelete = async (id: number) => {
    if (!confirm('Bạn có chắc muốn xóa chủ đề này không? Chỉ xóa được chủ đề chưa có từ vựng nào.')) return;
    try {
      await fetchApi(`/content-svc/taxonomy/vocab-topics/${id}`, { method: 'DELETE' });
      loadData();
    } catch (error) {
      // Lý do (vd. "Chủ đề đang có N từ vựng…") đã hiện toast từ fetchApi
      console.error(error);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Quản lý Chủ đề (Topics)</h2>
          <p className="mt-1 text-sm text-slate-500">{topics.length} chủ đề từ vựng</p>
        </div>
        <Button onClick={handleAdd} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer h-9 px-4 text-sm rounded-lg">
          <Plus className="mr-1.5 h-4 w-4" /> Thêm chủ đề
        </Button>
      </div>

      <div className="bg-white border-y sm:border sm:rounded-lg border-slate-200 overflow-x-auto">
        <Table className="w-full text-sm">
          <TableHeader className="bg-white border-b border-slate-200">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-[10%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider whitespace-nowrap px-4 py-3 h-auto">ID</TableHead>
              <TableHead className="w-[30%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">Mã (Code)</TableHead>
              <TableHead className="w-[35%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">Tên chủ đề</TableHead>
              <TableHead className="w-[15%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">Ngôn ngữ</TableHead>
              <TableHead className="w-[10%] text-right font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto px-4">Hành động</TableHead>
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
            ) : topics.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-48 text-center text-slate-400">
                  Không có chủ đề nào.
                </TableCell>
              </TableRow>
            ) : (
              topics.map((item) => (
                <TableRow key={item.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors group">
                  <TableCell className="px-4 py-3 font-mono text-[11px] text-slate-400 align-middle">
                    {item.id}
                  </TableCell>
                  <TableCell className="py-3 font-medium text-slate-600 align-middle">
                    {item.code}
                  </TableCell>
                  <TableCell className="py-3 text-slate-900 font-medium align-middle">
                    {item.name}
                  </TableCell>
                  <TableCell className="py-3 text-slate-500 align-middle uppercase text-xs">
                    {item.language}
                  </TableCell>
                  <TableCell className="py-3 px-4 text-right align-middle opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="flex justify-end items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="p-1 h-auto w-auto hover:bg-slate-100 hover:text-slate-800 text-slate-400 rounded"
                        onClick={() => handleEdit(item)}
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="p-1 h-auto w-auto hover:bg-rose-50 hover:text-rose-600 text-slate-400 rounded"
                        onClick={() => handleDelete(item.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <VocabularyTopicForm
        open={formOpen}
        onOpenChange={setFormOpen}
        initialData={editingItem}
        onSuccess={loadData}
      />
    </div>
  );
}
