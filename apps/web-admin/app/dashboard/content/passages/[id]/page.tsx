'use client';

import * as React from 'react';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { fetchApi } from '@/lib/api';
import { ArrowLeft, Check, Plus, Trash2, Edit2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FileUpload } from '@/components/ui/file-upload';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { RichTextEditor } from '@/components/ui/rich-text-editor';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { QuestionFormInner } from '@/components/admin/content/question-form-inner';

export default function PassageFormPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const unwrappedParams = React.use(params);
  const initialPassageId = unwrappedParams.id;
  const isEditingInitial = initialPassageId !== 'new';
  
  const [passageId, setPassageId] = useState(isEditingInitial ? initialPassageId : '');
  const [isEditing, setIsEditing] = useState(isEditingInitial);
  
  const [step, setStep] = useState(1);
  const [loadingTaxonomy, setLoadingTaxonomy] = useState(true);
  const [savingPassage, setSavingPassage] = useState(false);
  
  // Data from API
  const [parts, setParts] = useState<any[]>([]);
  const [passageTypes, setPassageTypes] = useState<any[]>([]);

  // Form State
  const [partId, setPartId] = useState('');
  const [typeId, setTypeId] = useState('');
  const [content, setContent] = useState('');
  const [transcript, setTranscript] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [questions, setQuestions] = useState<any[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  
  // Modal State
  const [openModal, setOpenModal] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string>('new');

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

        const [pData, ptData, existingPassage] = await Promise.all(promises);
        setParts(pData);
        setPassageTypes(ptData);
        
        if (isEditing && existingPassage) {
          setPartId(String(existingPassage.part?.id || existingPassage.partId || ''));
          setTypeId(String(existingPassage.type?.id || existingPassage.typeId || ''));
          setContent(existingPassage.content || '');
          setTranscript(existingPassage.transcript || '');
          setAudioUrl(existingPassage.audioUrl || '');
          setImageUrl(existingPassage.imageUrl || '');
          setQuestions(existingPassage.questions || []);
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
    if (content.trim().length < 20) next['content'] = 'Nội dung passage tối thiểu 20 ký tự';
    if (isListening && !transcript.trim()) next['transcript'] = 'Bài nghe cần transcript';
    setErrors(next);
    if (Object.keys(next).length) return false;
    
    setSavingPassage(true);
    try {
      const passageData: any = {
        partId: Number(partId),
        typeId: Number(typeId),
        content: content.trim() || null,
        transcript: transcript.trim() || null,
        audioUrl: audioUrl.trim() || null,
        imageUrl: imageUrl.trim() || null,
      };

      if (isEditing) {
        await fetchApi(`/content-svc/passages/${passageId}`, {
          method: 'PATCH',
          body: JSON.stringify(passageData),
        });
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

  const deleteQuestion = async (id: string) => {
    if (!confirm('Bạn có chắc chắn muốn xoá câu hỏi này?')) return;
    try {
      await fetchApi(`/content-svc/questions/${id}`, { method: 'DELETE' });
      setQuestions(prev => prev.filter(q => q.id !== id));
    } catch (e: any) {
      alert('Không thể xoá: ' + e.message);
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
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">{isEditingInitial ? "Chỉnh sửa passage" : "Tạo passage mới"}</h2>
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
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/50">
            <h3 className="font-semibold text-slate-800">Passage</h3>
          </div>
          <div className="p-5 space-y-8">
            
            {/* Phân loại */}
            <div>
              <h4 className="text-sm font-semibold text-slate-700 mb-4 pb-2 border-b border-slate-100">Phân loại</h4>
              <div className="grid grid-cols-2 gap-5">
                <div className="space-y-2">
                  <Label className="text-slate-700">Part <span className="text-rose-500">*</span></Label>
                  <Select
                    value={partId}
                    onValueChange={(val) => setPartId(val || '')}
                  >
                    <SelectTrigger className="w-full bg-white">
                    <SelectValue placeholder="Chọn Part">
                      {partId ? parts?.find(p => String(p.id) === String(partId))?.name || partId : "Chọn Part"}
                    </SelectValue>
                  </SelectTrigger>
                    <SelectContent>
                      {parts.filter(p => ['P3', 'P4', 'P6', 'P7'].includes(p.code)).map(p => (
                        <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-slate-700">Passage type <span className="text-rose-500">*</span></Label>
                  <Select value={typeId} onValueChange={(val) => setTypeId(val || '')}>
                    <SelectTrigger className="w-full bg-white">
                    <SelectValue placeholder="Chọn loại passage">
                      {typeId ? passageTypes?.find(t => String(t.id) === String(typeId))?.name || typeId : "Chọn loại passage"}
                    </SelectValue>
                  </SelectTrigger>
                    <SelectContent>
                      {passageTypes.map(t => (
                        <SelectItem key={t.id} value={String(t.id)}>{t.code} · {t.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            {/* Nội dung */}
            <div>
              <h4 className="text-sm font-semibold text-slate-700 mb-4 pb-2 border-b border-slate-100">Nội dung</h4>
              <div className="space-y-5">
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between">
                    <Label className="text-slate-700">Content <span className="text-rose-500">*</span></Label>
                    <span className="text-[11px] text-slate-400">Văn bản hiển thị cho học viên</span>
                  </div>
                  <div className={errors['content'] ? 'ring-2 ring-rose-500 ring-offset-2 rounded-md' : ''}>
                    <RichTextEditor
                      value={content}
                      onChange={setContent}
                      placeholder="Attention all staff. Beginning next Monday…"
                    />
                  </div>
                  {errors['content'] && <p className="text-xs text-rose-500 font-medium mt-2">{errors['content']}</p>}
                </div>

                {isListening && (
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between">
                      <Label className="text-slate-700">Transcript <span className="text-rose-500">*</span></Label>
                      <span className="text-[11px] text-slate-400">Bắt buộc với bài nghe</span>
                    </div>
                    <div className={errors['transcript'] ? 'ring-2 ring-rose-500 ring-offset-2 rounded-md' : ''}>
                      <RichTextEditor
                        value={transcript}
                        onChange={setTranscript}
                        placeholder="W: Are we still meeting the supplier at three?…"
                      />
                    </div>
                    {errors['transcript'] && <p className="text-xs text-rose-500 font-medium mt-2">{errors['transcript']}</p>}
                  </div>
                )}
              </div>
            </div>

            {/* Media */}
            <div>
              <h4 className="text-sm font-semibold text-slate-700 mb-4 pb-2 border-b border-slate-100">Media</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {isListening && (
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between">
                      <Label className="text-slate-700">Audio URL</Label>
                      <span className="text-[11px] text-slate-400">Nên có</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Input
                        value={audioUrl}
                        onChange={(e) => setAudioUrl(e.target.value)}
                        placeholder="https://..."
                        className="flex-1 bg-white"
                      />
                      <FileUpload 
                        folder="passages" 
                        accept="audio/*" 
                        label="Upload Audio" 
                        onUploadComplete={(url) => setAudioUrl(url)} 
                      />
                    </div>
                  </div>
                )}
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between">
                    <Label className="text-slate-700">Image URL</Label>
                    <span className="text-[11px] text-slate-400">Tuỳ chọn</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 bg-white"
                    />
                    <FileUpload 
                      folder="passages" 
                      accept="image/*" 
                      label="Upload Image" 
                      onUploadComplete={(url) => setImageUrl(url)} 
                    />
                  </div>
                </div>
              </div>
            </div>

          </div>
          
          <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/50 flex justify-end">
            <Button onClick={goStep2} disabled={savingPassage} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm">
              {savingPassage && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Lưu & Tiếp tục · Bộ câu hỏi
            </Button>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-slate-800">Bộ câu hỏi ({questions.length})</h3>
              <p className="text-xs text-slate-500 mt-1">Quản lý các câu hỏi thuộc passage này.</p>
            </div>
            <Button
              onClick={() => {
                setEditingQuestionId('new');
                setOpenModal(true);
              }}
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm h-8 px-3"
            >
              <Plus className="size-4 mr-1" />
              Thêm câu hỏi
            </Button>
          </div>
          <div className="p-0">
            {questions.length === 0 ? (
              <div className="p-10 text-center text-slate-500">Chưa có câu hỏi nào.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {questions.map((q, i) => {
                  // extract plain text from content if it's rich text (has html tags)
                  const plainTextContent = q.content ? q.content.replace(/<[^>]+>/g, '').substring(0, 100) : 'Chưa có nội dung';
                  const isPart6 = part?.code === 'P6';
                  const choices = q.choices || [];
                  const correctChoice = choices.find((c: any) => c.isCorrect);

                  return (
                    <div key={q.id} className="p-4 hover:bg-slate-50 transition-colors flex items-start justify-between group">
                      <div className="flex-1 min-w-0 pr-4">
                        <p className="text-sm font-medium text-slate-900 mb-1">
                          Câu {i + 1}: {plainTextContent}
                        </p>
                        
                        {!isPart6 && choices.length > 0 && (
                          <div className="flex gap-2 text-xs text-slate-500 mb-2 mt-2">
                            {choices.map((c: any) => (
                              <div key={c.label} className={c.isCorrect ? "font-semibold text-emerald-600" : ""}>
                                {c.label}. {c.content}
                              </div>
                            ))}
                          </div>
                        )}
                        
                        {isPart6 && correctChoice && (
                          <div className="text-xs text-slate-600 mb-2 pl-2 border-l-2 border-emerald-200">
                            Đáp án: <span className="font-semibold text-emerald-600">{correctChoice.label} - {correctChoice.content}</span>
                          </div>
                        )}
                        
                        <div className="flex gap-2 mt-1">
                          <span className={`text-[10px] px-2 py-0.5 rounded-full border ${
                            q.difficulty === 'easy' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' :
                            q.difficulty === 'hard' ? 'bg-rose-50 border-rose-200 text-rose-700' :
                            'bg-amber-50 border-amber-200 text-amber-700'
                          }`}>
                            {q.difficulty}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full border bg-slate-100 text-slate-600">
                            {choices.length || 4} lựa chọn
                          </span>
                          {q.questionType?.name && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full border bg-indigo-50 border-indigo-100 text-indigo-600">
                              {q.questionType.name}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity mt-1">
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          onClick={() => {
                            setEditingQuestionId(q.id);
                            setOpenModal(true);
                          }}
                          className="h-8 w-8 text-blue-600 hover:bg-blue-50"
                        >
                          <Edit2 className="size-4" />
                        </Button>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          onClick={() => deleteQuestion(q.id)}
                          className="h-8 w-8 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          
          <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/50 flex justify-between items-center">
            <Button variant="ghost" onClick={() => setStep(1)} className="text-slate-600 hover:bg-slate-100 h-9">
              Quay lại chỉnh sửa Passage
            </Button>
            <Button onClick={() => router.push('/dashboard/content/passages')} className="bg-white border-slate-300 text-slate-700 hover:bg-slate-50 shadow-sm h-9">
              Hoàn tất
            </Button>
          </div>
        </div>
      )}

      {/* Modal for Question Form */}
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
    </div>
  );
}
