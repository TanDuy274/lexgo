'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { fetchApi } from '@/lib/api';
import { Plus, X, HelpCircle, CheckCircle2, Clock, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { QuestionsTable, Question } from '@/components/admin/content/questions-table';
import { ContentDetailModal } from '@/components/admin/content/shared/content-detail-modal';
import { AdminPagination } from '@/components/admin/content/shared/admin-pagination';
import { ConfirmModal } from '@/components/admin/content/shared/confirm-modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export default function QuestionsPage() {
  const router = useRouter();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewingQuestion, setViewingQuestion] = useState<any>(null);
  const [deletingQuestionId, setDeletingQuestionId] = useState<string | null>(null);
  const [parts, setParts] = useState<any[]>([]);
  const [questionTypes, setQuestionTypes] = useState<any[]>([]);
  const [passages, setPassages] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<{ total: number; totalPages: number } | null>(null);
  const [selectedPartId, setSelectedPartId] = useState<string>('all');
  const [selectedSkill, setSelectedSkill] = useState<string>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');

  useEffect(() => { loadTaxonomy(); }, []);
  useEffect(() => { loadQuestions(page); }, [page, selectedPartId, selectedDifficulty, selectedStatus]);

  const loadTaxonomy = async () => {
    try {
      const [partsData, qtData, pData] = await Promise.all([
        fetchApi('/content-svc/taxonomy/parts').catch(() => []),
        fetchApi('/content-svc/taxonomy/question-types').catch(() => []),
        fetchApi('/content-svc/passages').catch(() => [])
      ]);
      setParts(partsData);
      setQuestionTypes(qtData);
      setPassages(pData?.data || pData || []);
    } catch (e) { console.error(e); }
  };

  const loadQuestions = async (pageNum: number) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(pageNum), limit: '20' });
      if (selectedPartId !== 'all') params.append('partId', selectedPartId);
      if (selectedDifficulty !== 'all') params.append('difficulty', selectedDifficulty);
      if (selectedStatus !== 'all') params.append('reviewStatus', selectedStatus);
      const qData = await fetchApi(`/content-svc/questions?${params.toString()}`);
      if (qData && qData.meta) {
        setQuestions(qData.data || []);
        setMeta({ total: qData.meta.total ?? 0, totalPages: qData.meta.totalPages || 1 });
      } else {
        setQuestions(Array.isArray(qData) ? qData : qData.data || []);
        setMeta(null);
      }
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const handleAddContent = () => router.push('/dashboard/content/questions/new');
  const handleEditQuestion = (q: Question) => router.push(`/dashboard/content/questions/${q.id}`);
  const handleViewQuestion = async (q: Question) => {
    try { setViewingQuestion(await fetchApi(`/content-svc/questions/${q.id}`)); }
    catch { setViewingQuestion(q); }
  };
  const handleDeleteQuestion = (id: string) => {
    setDeletingQuestionId(id);
  };
  const executeDelete = async () => {
    if (!deletingQuestionId) return;
    try { 
      await fetchApi(`/content-svc/questions/${deletingQuestionId}`, { method: 'DELETE' }); 
      await loadQuestions(page); 
    }
    catch { alert('Failed to delete question.'); }
    finally { setDeletingQuestionId(null); }
  };
  const handleReviewQuestion = async (id: string, action: 'approve' | 'reject', comment?: string) => {
    try {
      await fetchApi(`/content-svc/questions/${id}/review`, { method: 'PATCH', body: JSON.stringify({ status: action === 'approve' ? 'approved' : 'rejected', reason: comment }) });
      await loadQuestions(page);
    } catch (e: any) { alert(`Failed to ${action}: ${e?.message || 'Unknown error'}`); }
  };
  // handleSubmitQuestion is removed because it's handled in the separate page

  const displayedQuestions = questions.filter((q) => {
    if (selectedSkill === 'all') return true;
    return (q as any).part?.skill?.toLowerCase() === selectedSkill.toLowerCase();
  });
  const totalCount = meta?.total ?? questions.length;
  const pendingCount = questions.filter(q => (q.status || (q as any).reviewStatus) === 'pending').length;
  const approvedCount = questions.filter(q => (q.status || (q as any).reviewStatus) === 'approved').length;
  const hasActiveFilters = selectedPartId !== 'all' || selectedSkill !== 'all' || selectedDifficulty !== 'all' || selectedStatus !== 'all';

  return (
    <div className="mx-auto max-w-full min-w-0 space-y-6 animate-in fade-in duration-300">

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Questions</h2>
          <p className="mt-1 text-sm text-slate-500">{totalCount} bản ghi - bảng questions + choices + question_revisions. Tỉ lệ đúng lấy từ attempt_answers thật.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => router.push('/dashboard/content/questions/generate-ai')} variant="outline" className="border-indigo-200 text-indigo-700 hover:bg-indigo-50 shadow-sm cursor-pointer h-9 px-4 text-sm rounded-lg">
            <SlidersHorizontal className="mr-1.5 h-4 w-4" /> Sinh bằng AI
          </Button>
          <Button onClick={handleAddContent} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer h-9 px-4 text-sm rounded-lg">
            <Plus className="mr-1.5 h-4 w-4" /> Thêm câu hỏi
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex flex-wrap items-center gap-4">
          {/* Skill Filter */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">Kỹ năng</span>
            <Select value={selectedSkill} onValueChange={(v) => { setSelectedSkill(v || 'all'); setPage(1); }}>
              <SelectTrigger className="w-32 h-9 text-sm bg-white border-slate-200 cursor-pointer shadow-sm rounded-md">
                <SelectValue placeholder="Tất cả">
                  {selectedSkill === 'all' ? 'Tất cả' : selectedSkill === 'listening' ? 'Listening' : 'Reading'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                <SelectItem value="listening">Listening</SelectItem>
                <SelectItem value="reading">Reading</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">Part</span>
            <Select value={selectedPartId} onValueChange={(v) => { setSelectedPartId(v || 'all'); setPage(1); }}>
              <SelectTrigger className="w-44 h-9 text-sm bg-white border-slate-200 cursor-pointer shadow-sm rounded-md">
                <SelectValue placeholder="Tất cả">
                  {selectedPartId === 'all' ? 'Tất cả' : parts?.find(p => String(p.id) === selectedPartId)?.name || 'Tất cả'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                {parts?.filter(p => selectedSkill === 'all' || p.skill?.toLowerCase() === selectedSkill.toLowerCase())?.map((part) => (
                  <SelectItem key={part.id} value={String(part.id)}>{part.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">Độ khó</span>
            <Select value={selectedDifficulty} onValueChange={(v) => { setSelectedDifficulty(v || 'all'); setPage(1); }}>
              <SelectTrigger className="w-32 h-9 text-sm bg-white border-slate-200 cursor-pointer shadow-sm rounded-md">
                <SelectValue placeholder="Tất cả">
                  {selectedDifficulty === 'all' ? 'Tất cả' : 
                   selectedDifficulty === 'easy' ? 'Dễ' : 
                   selectedDifficulty === 'medium' ? 'Vừa' : 'Khó'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                <SelectItem value="easy">Dễ</SelectItem>
                <SelectItem value="medium">Vừa</SelectItem>
                <SelectItem value="hard">Khó</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">Review</span>
            <Select value={selectedStatus} onValueChange={(v) => { setSelectedStatus(v || 'all'); setPage(1); }}>
              <SelectTrigger className="w-32 h-9 text-sm bg-white border-slate-200 cursor-pointer shadow-sm rounded-md">
                <SelectValue placeholder="Tất cả">
                  {selectedStatus === 'all' ? 'Tất cả' : 
                   selectedStatus === 'pending' ? 'Chờ duyệt' : 
                   selectedStatus === 'approved' ? 'Đã duyệt' : 'Từ chối'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                <SelectItem value="pending">Chờ duyệt</SelectItem>
                <SelectItem value="approved">Đã duyệt</SelectItem>
                <SelectItem value="rejected">Từ chối</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {hasActiveFilters && (
            <button onClick={() => { setSelectedPartId('all'); setSelectedSkill('all'); setSelectedDifficulty('all'); setSelectedStatus('all'); setPage(1); }}
              className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 transition-colors cursor-pointer">
              <X className="h-4 w-4" /> Clear
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <QuestionsTable
        questions={displayedQuestions}
        loading={loading}
        onView={handleViewQuestion}
        onEdit={handleEditQuestion}
        onDelete={handleDeleteQuestion}
        onReview={handleReviewQuestion}
      />
      <AdminPagination page={page} totalPages={meta?.totalPages ?? 1} onPageChange={setPage} />

      <ContentDetailModal open={!!viewingQuestion} onOpenChange={(v) => { if (!v) setViewingQuestion(null); }} type="question" item={viewingQuestion} />

      <ConfirmModal
        open={!!deletingQuestionId}
        onOpenChange={(open) => { if (!open) setDeletingQuestionId(null); }}
        title="Xác nhận xóa"
        description="Bạn có chắc chắn muốn xóa câu hỏi này không? Hành động này không thể hoàn tác."
        onConfirm={executeDelete}
      />
    </div>
  );
}
