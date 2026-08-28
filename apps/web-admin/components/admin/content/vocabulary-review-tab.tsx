'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Check, X, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AdminPagination } from '@/components/admin/content/shared/admin-pagination';
import { Vocabulary } from '@/components/admin/content/vocabulary-table';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export function VocabularyReviewTab() {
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
      const params = new URLSearchParams({ page: String(pageNum), limit: '20', reviewStatus: 'pending' });
      const res = await fetchApi(`/content-svc/vocabulary?${params.toString()}`);
      if (res && res.meta) {
        setVocabulary(res.data || []);
        setMeta({ total: res.meta.total ?? 0, totalPages: res.meta.totalPages || 1 });
      } else {
        setVocabulary(Array.isArray(res) ? res : res.data || []);
        setMeta(null);
      }
    } catch (error) {
      console.error('Failed to load pending vocabulary', error);
    } finally {
      setLoading(false);
    }
  };

  const handleReview = async (id: string, status: 'approved' | 'rejected') => {
    try {
      await fetchApi(`/content-svc/vocabulary/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      // Remove from list or reload
      loadData(page);
    } catch (error) {
      console.error(error);
      alert('Đã có lỗi xảy ra khi duyệt từ.');
    }
  };

  const totalCount = meta?.total ?? vocabulary.length;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Hàng đợi duyệt</h2>
          <p className="mt-1 text-sm text-slate-500">{totalCount} từ vựng đang chờ duyệt</p>
        </div>
      </div>

      <div className="bg-white border-y sm:border sm:rounded-lg border-slate-200 overflow-x-auto">
        <Table className="w-full text-sm">
          <TableHeader className="bg-white border-b border-slate-200">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-[10%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider whitespace-nowrap px-4 py-3 h-auto">ID</TableHead>
              <TableHead className="w-[20%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">Từ vựng</TableHead>
              <TableHead className="w-[15%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">Phiên âm</TableHead>
              <TableHead className="w-[40%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">Nghĩa</TableHead>
              <TableHead className="w-[15%] text-right font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto px-4">Hành động</TableHead>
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
              vocabulary.map((item) => (
                <TableRow key={item.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors group">
                  <TableCell className="px-4 py-3 font-mono text-[11px] text-slate-400 align-middle">
                    {item.id.substring(0, 6)}
                  </TableCell>
                  <TableCell className="py-3 font-medium text-slate-800 align-middle">
                    <div className="flex items-center gap-1.5">
                      {item.word}
                      {item.isAiGenerated && (
                        <span title="Sinh bởi AI" className="text-indigo-500 bg-indigo-50 p-0.5 rounded">
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8" y2="16"/><line x1="16" y1="16" x2="16" y2="16"/></svg>
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="py-3 text-slate-500 align-middle font-mono text-xs">
                    {item.pronunciation || '/-/'}
                  </TableCell>
                  <TableCell className="py-3 text-slate-700 align-middle truncate max-w-[300px]" title={item.meaningVi}>
                    {item.meaningVi}
                  </TableCell>
                  <TableCell className="py-3 px-4 text-right align-middle">
                    <div className="flex justify-end gap-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs bg-green-50 text-green-700 border-green-200 hover:bg-green-100 hover:text-green-800"
                        onClick={() => handleReview(item.id, 'approved')}
                      >
                        <Check className="h-3 w-3 mr-1" /> Duyệt
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs bg-red-50 text-red-700 border-red-200 hover:bg-red-100 hover:text-red-800"
                        onClick={() => handleReview(item.id, 'rejected')}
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
    </div>
  );
}
