'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Plus, Trash2, Pencil, BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VocabularySetForm } from '@/components/admin/content/vocabulary-set-form';
import { VocabularySetWordsManager } from '@/components/admin/content/vocabulary-set-words-manager';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export function VocabularySetsTab() {
  const [sets, setSets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(undefined);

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

  const handleEdit = (item: any) => {
    setEditingItem(item);
    setFormOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Bạn có chắc muốn xóa bộ từ vựng này không?')) return;
    try {
      await fetchApi(`/content-svc/vocabulary-sets/${id}`, { method: 'DELETE' });
      loadData();
    } catch (error) {
      console.error(error);
      alert('Không thể xóa bộ từ này.');
    }
  };

  const handleManageWords = (id: string) => {
    setManagingSetId(id);
    setManagerOpen(true);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Vocabulary Sets</h2>
          <p className="mt-1 text-sm text-slate-500">Bộ từ của hệ thống, hiện cho mọi học viên ở mục Từ vựng. Bộ trống sẽ không hiện cho học viên.</p>
        </div>
        <Button onClick={handleAddSet} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer h-9 px-4 text-sm rounded-lg">
          <Plus className="mr-1.5 h-4 w-4" /> Thêm bộ từ
        </Button>
      </div>

      <div className="bg-white border-y sm:border sm:rounded-lg border-slate-200 overflow-x-auto">
        <Table className="w-full text-sm">
          <TableHeader className="bg-white border-b border-slate-200">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-[30%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto px-4">Tên bộ từ</TableHead>
              <TableHead className="w-[35%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">Mô tả</TableHead>
              <TableHead className="w-[15%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">Số từ</TableHead>
              <TableHead className="w-[20%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto px-4 text-right">Hành động</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={4} className="h-32 text-center text-slate-500">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" />
                    <span className="text-sm">Đang tải...</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : sets.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="h-48 text-center text-slate-400">
                  Chưa có bộ từ vựng nào.
                </TableCell>
              </TableRow>
            ) : (
              sets.map((set) => (
                <TableRow key={set.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors group">
                  <TableCell className="px-4 py-3 font-medium text-slate-800 align-middle">
                    {set.name}
                  </TableCell>
                  <TableCell className="py-3 text-slate-500 align-middle">
                    {set.description || '-'}
                  </TableCell>
                  <TableCell className="py-3 text-slate-500 align-middle">
                    {set.wordCount ?? 0} từ
                  </TableCell>
                  <TableCell className="py-3 px-4 text-right align-middle opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="flex justify-end items-center gap-1">
                      <Button variant="outline" size="sm" className="h-7 text-xs gap-1 hover:bg-slate-100 mr-2" onClick={() => handleManageWords(set.id)}>
                        <BookOpen className="w-3.5 h-3.5" /> Quản lý từ
                      </Button>
                      <Button variant="ghost" size="sm" className="p-1 h-auto w-auto hover:bg-slate-100 hover:text-slate-800 text-slate-400 rounded" onClick={() => handleEdit(set)}>
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button variant="ghost" size="sm" className="p-1 h-auto w-auto hover:bg-rose-50 hover:text-rose-600 text-slate-400 rounded" onClick={() => handleDelete(set.id)}>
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

      <VocabularySetForm 
        open={formOpen}
        onOpenChange={setFormOpen}
        initialData={editingItem}
        onSuccess={loadData}
      />

      <VocabularySetWordsManager
        open={managerOpen}
        onOpenChange={(o) => {
          setManagerOpen(o);
          // Thêm / bớt từ trong hộp quản lý → cập nhật cột "Số từ"
          if (!o) loadData();
        }}
        setId={managingSetId}
      />
    </div>
  );
}
