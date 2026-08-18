'use client';

import { useState, useEffect, useCallback } from 'react';
import { fetchApi } from '@/lib/api';
import { Plus, Search, Filter } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TestsTable, Test } from '@/components/admin/content/tests-table';
import { ContentDetailModal } from '@/components/admin/content/shared/content-detail-modal';
import { AdminPagination } from '@/components/admin/content/shared/admin-pagination';
import { ConfirmModal } from '@/components/admin/content/shared/confirm-modal';

export default function TestsPage() {
  const router = useRouter();
  const [tests, setTests] = useState<Test[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewingTest, setViewingTest] = useState<any>(null);
  const [deletingTestId, setDeletingTestId] = useState<string | null>(null);

  // ─── Filter state ────────────────────────────────────────────────
  const [filterExamId, setFilterExamId] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [filterSearch, setFilterSearch] = useState<string>('');

  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<{ total: number; totalPages: number } | null>(null);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [filterExamId, filterStatus, filterSearch]);

  // Load exams once (for filter dropdown + form)
  useEffect(() => {
    fetchApi('/content-svc/taxonomy/exams')
      .then((data: any) => setExams(Array.isArray(data) ? data : data?.data || []))
      .catch(() => setExams([]));
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterExamId) params.set('examId', filterExamId);
      if (filterStatus) params.set('status', filterStatus);
      if (filterSearch.trim()) params.set('search', filterSearch.trim());
      params.set('page', page.toString());
      params.set('limit', '20');

      const qs = params.toString();
      const tData = await fetchApi(`/content-svc/tests${qs ? `?${qs}` : ''}`).catch(() => []);
      if (tData && tData.meta) {
        setTests(tData.data || []);
        setMeta({ total: tData.meta.total ?? 0, totalPages: tData.meta.totalPages || 1 });
      } else {
        setTests(Array.isArray(tData) ? tData : tData?.data || []);
        setMeta(null);
      }
    } catch (error) {
      console.error('Failed to load tests', error);
    } finally {
      setLoading(false);
    }
  }, [filterExamId, filterStatus, filterSearch, page]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddContent = () => {
    router.push('/dashboard/content/tests/new');
  };

  const handleEditTest = (test: Test) => {
    router.push(`/dashboard/content/tests/${test.id}`);
  };

  const handleViewTest = async (test: Test) => {
    try {
      const detail = await fetchApi(`/content-svc/tests/${test.id}`);
      setViewingTest(detail);
    } catch {
      setViewingTest(test);
    }
  };

  const handleDeleteTest = (id: string) => {
    setDeletingTestId(id);
  };

  const executeDelete = async () => {
    if (!deletingTestId) return;
    try {
      await fetchApi(`/content-svc/tests/${deletingTestId}`, { method: 'DELETE' });
      await loadData();
    } catch (e) {
      console.error(e);
      alert('Failed to delete test.');
    } finally {
      setDeletingTestId(null);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Tests</h2>
          <p className="mt-1 text-sm text-slate-500">
            Để lập từ test_questions, chỉ dùng questions đã approved.
          </p>
        </div>
        <Button onClick={handleAddContent} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer h-9 px-4 text-sm rounded-lg">
          <Plus className="mr-1.5 h-4 w-4" />
          Tạo đề
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center bg-transparent pb-2">
        {/* Exam filter */}
        <select
          value={filterExamId}
          onChange={(e) => setFilterExamId(e.target.value)}
          className="flex h-9 rounded-md border border-slate-200 bg-white px-3 py-1 text-sm shadow-sm transition-colors focus:outline-none"
        >
          <option value="">Tất cả kỳ thi</option>
          {exams.map((exam) => (
            <option key={exam.id} value={exam.id}>{exam.name}</option>
          ))}
        </select>

        {/* Status filter */}
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="flex h-9 rounded-md border border-slate-200 bg-white px-3 py-1 text-sm shadow-sm transition-colors focus:outline-none"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="draft">Bản nháp</option>
          <option value="published">Đã xuất bản</option>
          <option value="archived">Lưu trữ</option>
        </select>

        {/* Search */}
        <div className="relative flex-1 min-w-0 max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            type="search"
            placeholder="Tìm kiếm..."
            className="pl-8 h-9 text-sm bg-white shadow-sm"
            value={filterSearch}
            onChange={(e) => setFilterSearch(e.target.value)}
          />
        </div>

        {/* Clear filters */}
        {(filterExamId || filterStatus || filterSearch) && (
          <Button
            variant="ghost"
            size="sm"
            className="text-sm text-slate-500 hover:text-slate-800 shrink-0 h-9"
            onClick={() => { setFilterExamId(''); setFilterStatus(''); setFilterSearch(''); }}
          >
            Clear
          </Button>
        )}
      </div>

      <TestsTable
        tests={tests}
        loading={loading}
        exams={exams}
        onView={handleViewTest}
        onEdit={handleEditTest}
        onDelete={handleDeleteTest}
      />
      <AdminPagination page={page} totalPages={meta?.totalPages ?? 1} onPageChange={setPage} />

      <ContentDetailModal
        open={!!viewingTest}
        onOpenChange={(v) => { if (!v) setViewingTest(null); }}
        type="test"
        item={viewingTest}
      />

      <ConfirmModal
        open={!!deletingTestId}
        onOpenChange={(open) => { if (!open) setDeletingTestId(null); }}
        title="Xác nhận xóa"
        description="Bạn có chắc chắn muốn xóa bài kiểm tra này không? Hành động này không thể hoàn tác."
        onConfirm={executeDelete}
      />
    </div>
  );
}
