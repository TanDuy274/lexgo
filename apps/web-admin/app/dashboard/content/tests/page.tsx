'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TestsTable, Test } from '@/components/admin/content/tests-table';
import { TestFormSheet } from '@/components/admin/content/test-form-sheet';

export default function TestsPage() {
  const [tests, setTests] = useState<Test[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [editingTest, setEditingTest] = useState<Test | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [tData, examsData] = await Promise.all([
        fetchApi('/content-svc/tests').catch(() => []),
        fetchApi('/content-svc/taxonomy/exams').catch(() => [])
      ]);
      setTests(Array.isArray(tData) ? tData : tData.data || []);
      setExams(examsData);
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
      if (editingTest) {
        // Extract status before sending metadata update — status must go through
        // the dedicated /status endpoint (draft→published→archived state machine).
        const { status, ...metadataData } = data as any;

        await fetchApi(`/content-svc/tests/${editingTest.id}`, {
          method: 'PATCH',
          body: JSON.stringify(metadataData)
        });

        // If the admin changed the status, call the dedicated transition endpoint.
        if (status && status !== editingTest.status) {
          try {
            await fetchApi(`/content-svc/tests/${editingTest.id}/status`, {
              method: 'PATCH',
              body: JSON.stringify({ status })
            });
          } catch (statusErr: any) {
            // Surface a meaningful error if the transition is invalid (e.g. archived→draft)
            const msg = statusErr?.message || 'Invalid status transition.';
            alert(`Status could not be changed: ${msg}`);
          }
        }
      } else {
        await fetchApi('/content-svc/tests', {
          method: 'POST',
          body: JSON.stringify(data)
        });
      }
      await loadData();
    } catch (e) {
      console.error(e);
      alert('Failed to save test.');
      throw e;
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
    </div>
  );
}
