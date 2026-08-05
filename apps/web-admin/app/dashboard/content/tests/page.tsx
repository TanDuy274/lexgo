'use client';

import { useState, useEffect, useCallback } from 'react';
import { fetchApi } from '@/lib/api';
import { Plus, Search, Filter } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TestsTable, Test } from '@/components/admin/content/tests-table';
import { TestFormSheet } from '@/components/admin/content/test-form-sheet';
import { ContentDetailModal } from '@/components/admin/content/content-detail-modal';
import { AdminPagination } from '@/components/admin/content/admin-pagination';

export default function TestsPage() {
  const [tests, setTests] = useState<Test[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [editingTest, setEditingTest] = useState<Test | null>(null);
  const [viewingTest, setViewingTest] = useState<any>(null);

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
    setEditingTest(null);
    setIsSheetOpen(true);
  };

  const handleEditTest = (test: Test) => {
    setEditingTest(test);
    setIsSheetOpen(true);
  };

  const handleViewTest = async (test: Test) => {
    try {
      const detail = await fetchApi(`/content-svc/tests/${test.id}`);
      setViewingTest(detail);
    } catch {
      setViewingTest(test);
    }
  };

  const handleDeleteTest = async (id: string) => {
    if (!confirm('Are you sure you want to delete this test?')) return;
    try {
      await fetchApi(`/content-svc/tests/${id}`, { method: 'DELETE' });
      await loadData();
    } catch (e) {
      console.error(e);
      alert('Failed to delete test.');
    }
  };

  const handleSubmitTest = async (data: Partial<Test>) => {
    try {
      // Strip fields that must NOT be sent to the metadata PATCH endpoint:
      // - questionIds / questions: handled by dedicated /questions endpoints
      // - status: handled by the /status state-machine endpoint
      // - exam, part: populated relation objects (can be very large, cause 413)
      const {
        status,
        questionIds: targetQuestionIds,
        questions: _questions,   // full relation objects — strip to avoid 413
        exam: _exam,
        ...metadataData
      } = data as any;

      if (editingTest) {
        // 1. Update metadata
        try {
          await fetchApi(`/content-svc/tests/${editingTest.id}`, {
            method: 'PATCH',
            body: JSON.stringify(metadataData)
          });
        } catch (metaErr: any) {
          alert(`Failed to save test metadata: ${metaErr?.message || 'Unknown error'}`);
          throw metaErr; // stop here
        }

        // 2. Sync status via state-machine endpoint if changed
        if (status && status !== editingTest.status) {
          try {
            await fetchApi(`/content-svc/tests/${editingTest.id}/status`, {
              method: 'PATCH',
              body: JSON.stringify({ status })
            });
          } catch (statusErr: any) {
            const msg = statusErr?.message || 'Invalid status transition.';
            alert(`Metadata was saved, but status could not be changed: ${msg}`);
          }
        }

        // 3. Sync question list via specialized endpoints
        if (targetQuestionIds !== undefined) {
          const testId = editingTest.id;

          try {
            // Fetch current question IDs from the test detail to diff accurately
            const detail = await fetchApi(`/content-svc/tests/${testId}`);
            const previousIds: string[] = (detail.questions || []).map((q: any) => q.id || q.questionId);
            const nextIds: string[] = targetQuestionIds as string[];

            // a) DELETE questions removed from the test
            const toRemove = previousIds.filter((id: string) => !nextIds.includes(id));
            for (const qid of toRemove) {
              await fetchApi(`/content-svc/tests/${testId}/questions/${qid}`, { method: 'DELETE' });
            }

            // b) POST new questions (idempotent — skip already-present ones)
            const toAdd = nextIds.filter((id: string) => !previousIds.includes(id));
            if (toAdd.length > 0) {
              await fetchApi(`/content-svc/tests/${testId}/questions`, {
                method: 'POST',
                body: JSON.stringify({ questionIds: toAdd })
              });
            }

            // c) PATCH reorder to enforce the full ordered sequence
            if (nextIds.length > 0) {
              await fetchApi(`/content-svc/tests/${testId}/questions/reorder`, {
                method: 'PATCH',
                body: JSON.stringify({
                  orders: nextIds.map((id: string, idx: number) => ({ questionId: id, orderNo: idx + 1 }))
                })
              });
            }
          } catch (syncErr: any) {
            alert(`Metadata saved, but failed to sync test questions: ${syncErr?.message || 'Unknown error'}. Please refresh the page to verify.`);
          }
        }
      } else {
        // Create: POST metadata (questionIds go through POST /questions after creation)
        const payload = {
          ...metadataData,
          examId: Number(metadataData.examId),
          durationMinutes: Number(metadataData.durationMinutes || 120),
        };
        let created: any;
        try {
          created = await fetchApi('/content-svc/tests', {
            method: 'POST',
            body: JSON.stringify(payload)
          });
        } catch (createErr: any) {
          alert(`Failed to create test: ${createErr?.message || 'Unknown error'}`);
          throw createErr;
        }

        // Attach initial questions if any were pre-selected
        if (targetQuestionIds && targetQuestionIds.length > 0) {
          try {
            await fetchApi(`/content-svc/tests/${created.id}/questions`, {
              method: 'POST',
              body: JSON.stringify({ questionIds: targetQuestionIds })
            });

            // Reorder questions to maintain part order
            await fetchApi(`/content-svc/tests/${created.id}/questions/reorder`, {
              method: 'PATCH',
              body: JSON.stringify({
                orders: targetQuestionIds.map((id: string, idx: number) => ({ questionId: id, orderNo: idx + 1 }))
              })
            });
          } catch (initQsErr: any) {
            alert(`Test created, but failed to assign initial questions: ${initQsErr?.message || 'Unknown error'}`);
          }
        }

        // Sync status state transition after creation if not draft
        if (status && status !== 'draft' && created?.id) {
          try {
            await fetchApi(`/content-svc/tests/${created.id}/status`, {
              method: 'PATCH',
              body: JSON.stringify({ status })
            });
          } catch (statusErr: any) {
            const msg = statusErr?.message || 'Status transition failed.';
            alert(`Test created, but status could not be changed to ${status}: ${msg}`);
          }
        }
      }
      await loadData();
    } catch (e) {
      console.error(e);
      // Already alerted specifically
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Tests Management</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage full test structures and question assignments.
          </p>
        </div>
        <Button onClick={handleAddContent}>
          <Plus className="mr-2 h-4 w-4" />
          Create Test
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center p-4 bg-white rounded-lg border border-slate-200 shadow-sm">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 shrink-0">
          <Filter className="h-3.5 w-3.5" />
          Filters
        </div>

        {/* Exam filter */}
        <select
          value={filterExamId}
          onChange={(e) => setFilterExamId(e.target.value)}
          className="flex h-9 rounded-md border border-slate-200 bg-slate-50/50 px-3 py-1 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
        >
          <option value="">All Exams</option>
          {exams.map((exam) => (
            <option key={exam.id} value={exam.id}>{exam.name}</option>
          ))}
        </select>

        {/* Status filter */}
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="flex h-9 rounded-md border border-slate-200 bg-slate-50/50 px-3 py-1 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
        >
          <option value="">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </select>

        {/* Search */}
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <Input
            type="search"
            placeholder="Search by title..."
            className="pl-8 h-9 text-sm bg-white"
            value={filterSearch}
            onChange={(e) => setFilterSearch(e.target.value)}
          />
        </div>

        {/* Clear filters */}
        {(filterExamId || filterStatus || filterSearch) && (
          <Button
            variant="ghost"
            size="sm"
            className="text-xs text-slate-500 hover:text-slate-800 shrink-0 h-9"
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

      <TestFormSheet
        open={isSheetOpen}
        onOpenChange={setIsSheetOpen}
        editingItem={editingTest}
        onSubmit={handleSubmitTest}
        exams={exams}
      />
      <ContentDetailModal
        open={!!viewingTest}
        onOpenChange={(v) => { if (!v) setViewingTest(null); }}
        type="test"
        item={viewingTest}
      />
    </div>
  );
}
