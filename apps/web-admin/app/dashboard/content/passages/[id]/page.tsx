'use client';

import * as React from 'react';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { fetchApi } from '@/lib/api';
import { ArrowLeft, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { QuestionFormInner } from '@/components/admin/content/question-form/question-form-inner';
import { PassageContentEditor } from '@/components/admin/content/passage-form/passage-content-editor';
import { PassageQuestionsList } from '@/components/admin/content/passage-form/passage-questions-list';
import { ConfirmModal } from '@/components/admin/content/shared/confirm-modal';
import { ReviewStatusBadge } from '@/components/admin/content/shared/badges';

export default function PassageFormPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const unwrappedParams = React.use(params);
  const initialPassageId = unwrappedParams.id;
  const isEditingInitial = initialPassageId !== 'new';
  
  const [passageId, setPassageId] = useState(isEditingInitial ? initialPassageId : '');
  const [isEditing, setIsEditing] = useState(isEditingInitial);
  const [isNewlyCreatedDraft, setIsNewlyCreatedDraft] = useState(!isEditingInitial);
  
  const [step, setStep] = useState(1);
  const [loadingTaxonomy, setLoadingTaxonomy] = useState(true);
  const [savingPassage, setSavingPassage] = useState(false);
  
  // Data from API
  const [parts, setParts] = useState<any[]>([]);
  const [passageTypes, setPassageTypes] = useState<any[]>([]);

  // Form State
  const [partId, setPartId] = useState('');
  const [typeId, setTypeId] = useState('');
  const [format, setFormat] = useState('single');
  const [content, setContent] = useState('');
  const [transcript, setTranscript] = useState('');
  const [translation, setTranslation] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [questions, setQuestions] = useState<any[]>([]);
  const [reviewStatus, setReviewStatus] = useState<string>('approved');
  const [originalReviewStatus, setOriginalReviewStatus] = useState<string>('approved');
  const [errors, setErrors] = useState<Record<string, string>>({});
  
  // Modal State
  const [openModal, setOpenModal] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string>('new');
  const [deletingQuestionId, setDeletingQuestionId] = useState<string | null>(null);
  const [cancelingDraft, setCancelingDraft] = useState(false);

  useEffect(() => {
    async function loadData() {
      try {
        const promises: Promise<any>[] = [
          fetchApi('/content-svc/taxonomy/parts').catch(() => []),
          fetchApi('/content-svc/taxonomy/passage-types').catch(() => []),
        ];
        if (isEditing) {
          promises.push(fetchApi(`/content-svc/passages/${passageId}`).catch(() => null));
        }

        const formatToHtml = (text: string) => {
          if (!text) return '';
          if (text.includes('<p>') || text.includes('<br>')) return text;
          return text.split('\n').map(line => `<p>${line}</p>`).join('');
        };

        const [pData, ptData, existingPassage] = await Promise.all(promises);
        setParts(pData);
        setPassageTypes(ptData);
        
        if (isEditing && existingPassage) {
          setPartId(String(existingPassage.part?.id || existingPassage.partId || ''));
          setTypeId(String(existingPassage.type?.id || existingPassage.typeId || ''));
          setFormat(existingPassage.format || 'single');
          setContent(formatToHtml(existingPassage.content || ''));
          setTranscript(formatToHtml(existingPassage.transcript || ''));
          setTranslation(formatToHtml(existingPassage.translation || ''));
          setAudioUrl(existingPassage.audioUrl || '');
          setImageUrl(existingPassage.imageUrl || '');
          setQuestions(existingPassage.questions || []);
          setReviewStatus(existingPassage.reviewStatus || 'approved');
          setOriginalReviewStatus(existingPassage.reviewStatus || 'approved');
        } else {
          // Default selects for new
          if (pData.length > 0) {
            const allowedParts = pData.filter((p: any) => ['P3', 'P4', 'P6', 'P7'].includes(p.code));
            const firstPart = allowedParts.length > 0 ? allowedParts[0] : pData[0];
            setPartId(String(firstPart.id));
          }
          if (ptData.length > 0) {
            setTypeId(String(ptData[0].id));
          }
        }
      } catch (error) {
        console.error(error);
      } finally {
        setLoadingTaxonomy(false);
      }
    }
    loadData();
  }, [isEditing, passageId]);

  const part = parts.find(p => String(p.id) === String(partId));
  const isListening = part?.skill?.toLowerCase() === 'listening';

  const savePassage = async () => {
    const next: Record<string, string> = {};
    if (!isListening && content.trim().length < 20) next['content'] = 'Nội dung passage tối thiểu 20 ký tự';
    if (isListening && !transcript.trim()) next['transcript'] = 'Bài nghe cần transcript';
    setErrors(next);
    if (Object.keys(next).length) return false;
    
    setSavingPassage(true);
    try {
      const passageData: any = {
        partId: Number(partId),
        typeId: typeId ? Number(typeId) : null,
        format: part?.code === 'P7' ? format : null,
        content: content.trim() || null,
        transcript: transcript.trim() || null,
        translation: translation.trim() || null,
        audioUrl: audioUrl.trim() || null,
        imageUrl: imageUrl.trim() || null,
      };

      if (isEditing) {
        await fetchApi(`/content-svc/passages/${passageId}`, {
          method: 'PATCH',
          body: JSON.stringify(passageData),
        });
        if (reviewStatus !== originalReviewStatus) {
          try {
            await fetchApi(`/content-svc/passages/${passageId}/review`, {
              method: 'PATCH',
              body: JSON.stringify({ status: reviewStatus }),
            });
            setOriginalReviewStatus(reviewStatus);
          } catch (e: any) {
            console.error('Lỗi khi cập nhật trạng thái:', e);
            alert('Lưu passage thành công, nhưng không thể cập nhật trạng thái: ' + e.message);
            setReviewStatus(originalReviewStatus); // Revert status on UI
          }
        }
        return true;
      } else {
        const newPassage = await fetchApi('/content-svc/passages', {
          method: 'POST',
          body: JSON.stringify(passageData),
        });
        setPassageId(newPassage.id);
        setIsEditing(true);
        // Silently update URL so refresh doesn't lose it
        window.history.replaceState(null, '', `/admin/dashboard/content/passages/${newPassage.id}`);
        return true;
      }
    } catch (e: any) {
      alert(`Lỗi lưu passage: ${e.message}`);
      return false;
    } finally {
      setSavingPassage(false);
    }
  };

  const goStep2 = async () => {
    const success = await savePassage();
    if (success) {
      setStep(2);
    }
  };

  const handleQuestionSaved = (savedQuestion: any, isCreateAnother: boolean) => {
    setQuestions(prev => {
      const exists = prev.find(q => q.id === savedQuestion.id);
      if (exists) {
        return prev.map(q => q.id === savedQuestion.id ? savedQuestion : q);
      }
      return [...prev, savedQuestion];
    });
    
    if (!isCreateAnother) {
      setOpenModal(false);
    } else {
      setEditingQuestionId('new');
    }
  };

  const deleteQuestion = (id: string) => {
    setDeletingQuestionId(id);
  };

  const executeDeleteQuestion = async () => {
    if (!deletingQuestionId) return;
    try {
      await fetchApi(`/content-svc/questions/${deletingQuestionId}`, { method: 'DELETE' });
      setQuestions(prev => prev.filter(q => q.id !== deletingQuestionId));
    } catch (e: any) {
      alert('Không thể xoá: ' + e.message);
    } finally {
      setDeletingQuestionId(null);
    }
  };

  const handleCancelAndDeletePassage = () => {
    if (!isEditingInitial && passageId) {
      setCancelingDraft(true);
    }
  };

  const executeCancelAndDeletePassage = async () => {
    try {
      await fetchApi(`/content-svc/passages/${passageId}`, { method: 'DELETE' });
      router.push('/dashboard/content/passages');
    } catch (e: any) {
      alert('Lỗi khi xóa passage: ' + e.message);
      setCancelingDraft(false);
    }
  };

  const handleReviewPassage = async (action: 'approve' | 'reject') => {
    try {
      await fetchApi(`/content-svc/passages/${passageId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: action === 'approve' ? 'approved' : 'rejected',
        }),
      });
      setReviewStatus(action === 'approve' ? 'approved' : 'rejected');
    } catch (e: any) {
      alert(`Lỗi khi ${action === 'approve' ? 'duyệt' : 'từ chối'}: ` + e.message);
    }
  };

  if (loadingTaxonomy) {
    return <div className="p-10 text-center text-slate-500 animate-pulse">Đang tải cấu trúc dữ liệu...</div>;
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 animate-in fade-in duration-300 pb-10">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">{isEditingInitial ? "Chỉnh sửa passage" : "Tạo passage mới"}</h2>
            {isEditingInitial && <ReviewStatusBadge status={reviewStatus} />}
          </div>
          <p className="mt-1 text-sm text-slate-500">Bước 1: nội dung & media · Bước 2: bộ câu hỏi gắn với passage</p>
        </div>
        <Button variant="ghost" onClick={() => router.push('/dashboard/content/passages')} className="h-9 px-4 text-sm text-slate-600 hover:text-slate-900 hover:bg-slate-100">
          <ArrowLeft className="mr-1.5 size-4" /> Quay lại
        </Button>
      </div>

      {/* Stepper */}
      <ol className="flex items-center gap-2 text-[13px] font-medium">
        {['Passage & media', 'Bộ câu hỏi'].map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            <span
              className={`flex size-6 items-center justify-center rounded-full border text-[11px] transition-colors ${
                step > i + 1
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : step === i + 1
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-300 text-slate-400 bg-slate-50'
              }`}
            >
              {step > i + 1 ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className={step >= i + 1 ? 'text-slate-900' : 'text-slate-400'}>
              {label}
            </span>
            {i === 0 && <span className="mx-2 h-px w-10 bg-slate-200" />}
          </li>
        ))}
      </ol>

      {/* Wizard Content */}
      {step === 1 ? (
        <PassageContentEditor
          parts={parts}
          passageTypes={passageTypes}
          partId={partId}
          setPartId={setPartId}
          typeId={typeId}
          setTypeId={setTypeId}
          format={format}
          setFormat={setFormat}
          content={content}
          setContent={setContent}
          transcript={transcript}
          setTranscript={setTranscript}
          translation={translation}
          setTranslation={setTranslation}
          audioUrl={audioUrl}
          setAudioUrl={setAudioUrl}
          imageUrl={imageUrl}
          setImageUrl={setImageUrl}
          errors={errors}
          isListening={!!isListening}
          savingPassage={savingPassage}
          onSaveAndContinue={goStep2}
          reviewStatus={reviewStatus}
          setReviewStatus={setReviewStatus}
          isEditing={isEditing}
        />
      ) : (
        <PassageQuestionsList
          questions={questions}
          part={part}
          onAddQuestion={() => {
            setEditingQuestionId('new');
            setOpenModal(true);
          }}
          onEditQuestion={(id) => {
            setEditingQuestionId(id);
            setOpenModal(true);
          }}
          onDeleteQuestion={deleteQuestion}
          onBackToPassage={() => setStep(1)}
          onFinish={() => router.push('/dashboard/content/passages')}
          onCancelAndDeletePassage={handleCancelAndDeletePassage}
          isNewlyCreatedDraft={isNewlyCreatedDraft}
        />
      )}

      {/* Modals */}
      <Dialog open={openModal} onOpenChange={setOpenModal}>
        <DialogContent className="w-[95vw] sm:max-w-5xl p-0 overflow-y-auto max-h-[90vh] custom-scrollbar bg-slate-50">
          <DialogTitle className="sr-only">Form tạo câu hỏi</DialogTitle>
          <DialogDescription className="sr-only">Form tạo câu hỏi</DialogDescription>
          {openModal && (
            <div className="p-6">
              <QuestionFormInner
                questionId={editingQuestionId}
                passageId={passageId}
                initialPartId={partId}
                hideHeader={true}
                onSaved={handleQuestionSaved}
                onCancel={() => setOpenModal(false)}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmModal
        open={!!deletingQuestionId}
        onOpenChange={(open) => { if (!open) setDeletingQuestionId(null); }}
        title="Xác nhận xóa"
        description="Bạn có chắc chắn muốn xoá câu hỏi này không?"
        onConfirm={executeDeleteQuestion}
      />

      <ConfirmModal
        open={cancelingDraft}
        onOpenChange={setCancelingDraft}
        title="Hủy passage"
        description="Bạn có chắc chắn muốn hủy và xóa passage rác vừa tạo này không?"
        onConfirm={executeCancelAndDeletePassage}
      />
    </div>
  );
}
