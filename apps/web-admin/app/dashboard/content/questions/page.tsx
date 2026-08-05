'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { QuestionsTable, Question } from '@/components/admin/content/questions-table';
import { QuestionFormSheet } from '@/components/admin/content/question-form-sheet';
import { ContentDetailModal } from '@/components/admin/content/content-detail-modal';
import { AdminPagination } from '@/components/admin/content/admin-pagination';

export default function QuestionsPage() {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [viewingQuestion, setViewingQuestion] = useState<any>(null);
  const [parts, setParts] = useState<any[]>([]);
  const [questionTypes, setQuestionTypes] = useState<any[]>([]);
  const [passages, setPassages] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<{ total: number; totalPages: number } | null>(null);

  useEffect(() => {
    loadTaxonomy();
  }, []);

  useEffect(() => {
    loadQuestions(page);
  }, [page]);

  const loadTaxonomy = async () => {
    try {
      const [partsData, qtData, pData] = await Promise.all([
        fetchApi('/content-svc/taxonomy/parts').catch(() => []),
        fetchApi('/content-svc/taxonomy/question-types').catch(() => []),
        fetchApi('/content-svc/passages').catch(() => [])
      ]);
      setParts(partsData);
      setQuestionTypes(qtData);
      setPassages(Array.isArray(pData) ? pData : pData.data || []);
    } catch (error) {
      console.error('Failed to load taxonomy data', error);
    }
  };

  const loadQuestions = async (pageNum: number) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(pageNum), limit: '20' });
      const qData = await fetchApi(`/content-svc/questions?${params.toString()}`);
      if (qData && qData.meta) {
        setQuestions(qData.data || []);
        setMeta({ total: qData.meta.total ?? 0, totalPages: qData.meta.totalPages || 1 });
      } else {
        setQuestions(Array.isArray(qData) ? qData : qData.data || []);
        setMeta(null);
      }
    } catch (error) {
      console.error('Failed to load questions', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddContent = () => {
    setEditingQuestion(null);
    setIsSheetOpen(true);
  };

  const handleEditQuestion = (question: Question) => {
    setEditingQuestion(question);
    setIsSheetOpen(true);
  };

  const handleViewQuestion = async (question: Question) => {
    // Fetch the full detail with all relations for the detail modal
    try {
      const detail = await fetchApi(`/content-svc/questions/${question.id}`);
      setViewingQuestion(detail);
    } catch {
      setViewingQuestion(question);
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    if (!confirm('Are you sure you want to delete this question?')) return;
    try {
      await fetchApi(`/content-svc/questions/${id}`, { method: 'DELETE' });
      await loadQuestions(page);
    } catch (e) {
      console.error(e);
      alert('Failed to delete question.');
    }
  };

  const handleReviewQuestion = async (id: string, action: 'approve' | 'reject', comment?: string) => {
    // Backend DTO: { status: 'approved' | 'rejected', reason?: string }
    const status = action === 'approve' ? 'approved' : 'rejected';
    try {
      await fetchApi(`/content-svc/questions/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reason: comment })
      });
      await loadQuestions(page);
    } catch (e: any) {
      console.error(e);
      alert(`Failed to ${action} question: ${e?.message || 'Unknown error'}`);
    }
  };

  const handleSubmitQuestion = async (data: Partial<Question>) => {
    try {
      if (editingQuestion) {
        await fetchApi(`/content-svc/questions/${editingQuestion.id}`, {
          method: 'PATCH',
          body: JSON.stringify(data)
        });
      } else {
        await fetchApi('/content-svc/questions', {
          method: 'POST',
          body: JSON.stringify(data)
        });
      }
      await loadQuestions(page);
    } catch (e) {
      console.error(e);
      alert('Failed to save question.');
      throw e;
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Questions Management</h2>
          <p className="mt-1 text-sm text-muted-foreground">Manage question bank, variants, and correct answers.</p>
        </div>
        <Button onClick={handleAddContent}>
          <Plus className="mr-2 h-4 w-4" />
          Add Question
        </Button>
      </div>

      <QuestionsTable 
        questions={questions} 
        loading={loading} 
        onView={handleViewQuestion}
        onEdit={handleEditQuestion}
        onDelete={handleDeleteQuestion}
        onReview={handleReviewQuestion}
      />
      <AdminPagination page={page} totalPages={meta?.totalPages ?? 1} onPageChange={setPage} />

      <QuestionFormSheet 
        open={isSheetOpen} 
        onOpenChange={setIsSheetOpen} 
        editingItem={editingQuestion}
        onSubmit={handleSubmitQuestion}
        parts={parts}
        questionTypes={questionTypes}
        passages={passages}
      />
      <ContentDetailModal
        open={!!viewingQuestion}
        onOpenChange={(v) => { if (!v) setViewingQuestion(null); }}
        type="question"
        item={viewingQuestion}
      />
    </div>
  );
}
