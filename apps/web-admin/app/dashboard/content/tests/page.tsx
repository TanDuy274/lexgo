'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TestsTable, Test } from '@/components/admin/content/tests-table';
import { TestFormSheet } from '@/components/admin/content/test-form-sheet';
import { ContentDetailModal } from '@/components/admin/content/content-detail-modal';

export default function TestsPage() {
  const [tests, setTests] = useState<Test[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [editingTest, setEditingTest] = useState<Test | null>(null);
  const [viewingTest, setViewingTest] = useState<any>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [tData, examsData] = await Promise.all([
        fetchApi('/content-svc/tests?type=full_test').catch(() => []),
        fetchApi('/content-svc/taxonomy/exams').catch(() => [])
      ]);
      setTests(Array.isArray(tData) ? tData : tData.data || []);
      setExams(Array.isArray(examsData) ? examsData : examsData?.data || []);
    } catch (error) {
      console.error('Failed to load tests', error);
    } finally {
      setLoading(false);
    }
  };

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
      // Always strip questionIds and status from the metadata payload —
      // each has its own dedicated endpoint with stricter semantics.
      const { status, questionIds: targetQuestionIds, ...metadataData } = data as any;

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

        // 3. Sync question list via specialized endpoints (Bug 3 fix)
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

            // Reorder questions to keep strict P1 -> P7 sequence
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
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Tests Management</h2>
          <p className="mt-1 text-sm text-muted-foreground">Manage test structures, exams, and question assignments.</p>
        </div>
        <Button onClick={handleAddContent}>
          <Plus className="mr-2 h-4 w-4" />
          Create Test
        </Button>
      </div>

      <TestsTable 
        tests={tests} 
        loading={loading} 
        onView={handleViewTest}
        onEdit={handleEditTest}
        onDelete={handleDeleteTest}
      />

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
