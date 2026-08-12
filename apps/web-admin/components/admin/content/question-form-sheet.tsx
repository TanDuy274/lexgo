'use client';

import { useState, useEffect } from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { fetchApi } from '@/lib/api';
import { Checkbox } from '@/components/ui/checkbox';

const labels = ['A', 'B', 'C', 'D'] as const;
type DraftChoice = { label: string; content: string };
const emptyChoices = (): DraftChoice[] => labels.map((label) => ({ label, content: '' }));

type Difficulty = 'easy' | 'medium' | 'hard';
type ReviewStatus = 'pending' | 'approved' | 'rejected';

export function QuestionFormSheet({
  open,
  onOpenChange,
  defaultPartId,
  defaultPassageId,
  parts,
  questionTypes,
  onSubmit,
  editingItem,
  passages: propPassages,
  variant,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  defaultPartId?: number;
  defaultPassageId?: string | null;
  parts: any[];
  questionTypes: any[];
  onSubmit?: (data: any) => Promise<void>;
  editingItem?: any;
  passages?: any[];
  variant?: string;
}) {
  const [partId, setPartId] = useState(String(defaultPartId ?? ''));
  const [passageId, setPassageId] = useState(defaultPassageId ?? '');
  const [questionTypeId, setQuestionTypeId] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [content, setContent] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [explanation, setExplanation] = useState('');
  const [choices, setChoices] = useState<DraftChoice[]>(emptyChoices());
  const [correct, setCorrect] = useState('A');
  const [isAi, setIsAi] = useState(false);
  const [reviewStatus, setReviewStatus] = useState<ReviewStatus>('pending');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [passages, setPassages] = useState<any[]>([]);

  useEffect(() => {
    if (open) {
      if (editingItem) {
        setPartId(String(editingItem.part?.id || editingItem.partId || ''));
        setPassageId(String(editingItem.passage?.id || editingItem.passageId || ''));
        setQuestionTypeId(String(editingItem.questionType?.id || editingItem.questionTypeId || ''));
        setDifficulty(editingItem.difficulty || 'medium');
        setContent(editingItem.content || '');
        setAudioUrl(editingItem.audioUrl || '');
        setExplanation(editingItem.explanation || '');
        setIsAi(!!editingItem.isAiGenerated);
        setReviewStatus(editingItem.reviewStatus || editingItem.status || 'pending');
        if (editingItem.choices && editingItem.choices.length === 4) {
          setChoices(editingItem.choices.map((c: any) => ({ label: c.label, content: c.content })));
          const correctChoice = editingItem.choices.find((c: any) => c.isCorrect);
          if (correctChoice) setCorrect(correctChoice.label);
        } else {
          setChoices(emptyChoices());
          setCorrect('A');
        }
      } else {
        reset();
        if (defaultPartId) setPartId(String(defaultPartId));
        if (defaultPassageId) setPassageId(defaultPassageId);
        if (parts.length > 0 && !defaultPartId) setPartId(String(parts[0].id));
        if (questionTypes.length > 0) setQuestionTypeId(String(questionTypes[0].id));
      }
    }
  }, [open, editingItem, parts, questionTypes, defaultPartId, defaultPassageId]);

  useEffect(() => {
    if (partId) {
      fetchApi(`/content-svc/passages?partId=${partId}&limit=50`)
        .then(res => setPassages(res.data || res || []))
        .catch(() => setPassages([]));
    }
  }, [partId]);

  const part = parts.find(p => String(p.id) === partId);
  const needsPassage = [3, 4, 6, 7].includes(Number(partId));

  const reset = () => {
    setContent('');
    setExplanation('');
    setAudioUrl('');
    setChoices(emptyChoices());
    setCorrect('A');
    setErrors({});
  };

  const submit = async () => {
    const next: Record<string, string> = {};
    if (content.trim().length < 10) next['content'] = 'Nội dung câu hỏi tối thiểu 10 ký tự';
    if (explanation.trim().length < 5) next['explanation'] = 'Cần giải thích đáp án';
    if (choices.some((c) => !c.content.trim())) next['choices'] = 'Cần nhập đủ 4 phương án';
    if (needsPassage && !passageId) next['passageId'] = 'Part này bắt buộc gắn passage';
    setErrors(next);
    if (Object.keys(next).length) return;

    try {
      const payload = {
        partId: Number(partId),
        passageId: passageId || null,
        questionTypeId: Number(questionTypeId),
        content: content.trim(),
        audioUrl: audioUrl.trim() || null,
        difficulty,
        explanation: explanation.trim(),
        isAiGenerated: isAi,
        status: reviewStatus,
        choices: choices.map((c) => ({
          label: c.label,
          content: c.content.trim(),
          isCorrect: c.label === correct,
        })),
      };

      if (onSubmit) {
        await onSubmit(payload);
        reset();
        onOpenChange(false);
      } else {
        if (editingItem) {
          await fetchApi(`/content-svc/questions/${editingItem.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload)
          });
          
          // Cập nhật trạng thái duyệt nếu khác pending
          if (reviewStatus && reviewStatus !== 'pending') {
            await fetchApi(`/content-svc/questions/${editingItem.id}/review`, {
              method: 'PATCH',
              body: JSON.stringify({ status: reviewStatus })
            }).catch(e => console.error("Không thể cập nhật trạng thái:", e));
          }
          
          alert('Đã cập nhật câu hỏi thành công');
        } else {
          const created = await fetchApi('/content-svc/questions', {
            method: 'POST',
            body: JSON.stringify(payload)
          });
          
          // Cập nhật trạng thái duyệt nếu khác pending
          if (reviewStatus && reviewStatus !== 'pending' && created?.id) {
            await fetchApi(`/content-svc/questions/${created.id}/review`, {
              method: 'PATCH',
              body: JSON.stringify({ status: reviewStatus })
            }).catch(e => console.error("Không thể cập nhật trạng thái:", e));
          }
          
          alert('Đã thêm câu hỏi thành công');
        }
        reset();
        onOpenChange(false);
        window.location.reload();
      }
    } catch (e: any) {
      alert(`Có lỗi xảy ra: ${e.message}`);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 bg-white p-0 sm:max-w-md border-l border-slate-200 shadow-2xl">
        <SheetHeader className="shrink-0 border-b border-slate-100 px-5 py-4 text-left">
          <SheetTitle className="text-base font-semibold text-slate-900">{editingItem ? 'Sửa câu hỏi' : 'Thêm câu hỏi'}</SheetTitle>
          <SheetDescription className="text-xs text-slate-500">
            Ghi vào bảng questions + choices. Format khoá theo part đã chọn.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-6 px-5 py-5 overflow-y-auto">
          {/* Form Section 1 */}
          <div className="space-y-4">
            <h4 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">Phân loại</h4>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[10px] uppercase font-bold text-slate-500">Part <span className="text-rose-500">*</span></Label>
                <Select value={partId} onValueChange={(v) => { setPartId(v || ''); setPassageId(''); }}>
                  <SelectTrigger className="bg-white h-9 text-[13px] border-slate-200"><SelectValue placeholder="Chọn part" /></SelectTrigger>
                  <SelectContent>
                    {parts.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)} className="text-[13px]">{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] uppercase font-bold text-slate-500">Question type <span className="text-rose-500">*</span></Label>
                <Select value={questionTypeId} onValueChange={(v) => setQuestionTypeId(v || '')}>
                  <SelectTrigger className="bg-white h-9 text-[13px] border-slate-200"><SelectValue placeholder="Loại câu hỏi" /></SelectTrigger>
                  <SelectContent>
                    {questionTypes.map((t) => (
                      <SelectItem key={t.id} value={String(t.id)} className="text-[13px]">{t.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] uppercase font-bold text-slate-500">Độ khó <span className="text-rose-500">*</span></Label>
                <Select value={difficulty} onValueChange={(v) => setDifficulty(v as Difficulty)}>
                  <SelectTrigger className="bg-white h-9 text-[13px] border-slate-200"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="easy" className="text-[13px]">Dễ</SelectItem>
                    <SelectItem value="medium" className="text-[13px]">Vừa</SelectItem>
                    <SelectItem value="hard" className="text-[13px]">Khó</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            
            <div className="space-y-1.5 pt-1">
              <div className="flex items-baseline justify-between">
                <Label className="text-[10px] uppercase font-bold text-slate-500">Passage</Label>
                {!needsPassage && <span className="text-[10px] text-slate-400">Part này không cần passage</span>}
              </div>
              <Select value={passageId} disabled={!needsPassage} onValueChange={(v) => setPassageId(v || '')}>
                <SelectTrigger className={`bg-white h-9 text-[13px] border-slate-200 ${errors['passageId'] ? 'border-rose-500 focus:ring-rose-500' : ''}`}>
                  <SelectValue placeholder={needsPassage ? "— Chọn passage —" : "null"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none" disabled className="text-[13px]">— Chọn passage —</SelectItem>
                  {passages.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)} className="text-[13px]">{p.id} · {(p.content || '').slice(0, 48)}…</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors['passageId'] && <p className="text-xs text-rose-500 font-medium">{errors['passageId']}</p>}
            </div>
          </div>

          <div className="h-px bg-slate-100" />

          {/* Form Section 2 */}
          <div className="space-y-4 pt-1">
            <h4 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">Nội dung</h4>
            
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between">
                <Label className="text-[10px] uppercase font-bold text-slate-500">Question content <span className="text-rose-500">*</span></Label>
                <span className="text-[10px] text-slate-400 font-medium">{content.length}/500</span>
              </div>
              <textarea
                rows={3}
                value={content}
                onChange={(e: any) => setContent(e.target.value)}
                placeholder="What is the main purpose of the talk?"
                className={`flex min-h-[80px] w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-[13px] ring-offset-white placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 ${errors['content'] ? 'border-rose-500 focus-visible:ring-rose-500' : ''}`}
              />
              {errors['content'] && <p className="text-xs text-rose-500 font-medium">{errors['content']}</p>}
            </div>

            {part?.skill?.toLowerCase() === 'listening' && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-baseline justify-between">
                  <Label className="text-[10px] uppercase font-bold text-slate-500">Audio_url</Label>
                  <span className="text-[10px] text-slate-400 font-medium">tuỳ chọn</span>
                </div>
                <Input value={audioUrl} onChange={(e) => setAudioUrl(e.target.value)} placeholder="media/audio/p3/xxxx.mp3" className="bg-white h-9 text-[13px] border-slate-200" />
              </div>
            )}

            <div className="space-y-2 pt-1">
              <Label className="text-[10px] uppercase font-bold text-slate-500">Choices <span className="text-rose-500">*</span></Label>
              <div className="space-y-2">
                {choices.map(c => {
                  const isChecked = correct === c.label;
                  return (
                    <div key={c.label} className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCorrect(c.label)}
                        className={`w-7 h-7 flex items-center justify-center rounded text-[11px] font-bold transition-colors ${isChecked ? 'bg-indigo-600 text-white border border-indigo-600' : 'bg-slate-100 text-slate-500 border border-slate-200 hover:bg-slate-200'}`}
                      >
                        {c.label}
                      </button>
                      <input
                        type="text"
                        value={c.content} 
                        onChange={(e: any) => setChoices(prev => prev.map(ch => ch.label === c.label ? { ...ch, content: e.target.value } : ch))}
                        placeholder={`Phương án ${c.label}`}
                        className="flex-1 w-full px-3 py-1.5 h-8 text-[13px] border border-slate-200 rounded outline-none bg-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-shadow placeholder:text-slate-400"
                      />
                    </div>
                  );
                })}
              </div>
              {errors['choices'] && <p className="text-xs text-rose-500 font-medium">{errors['choices']}</p>}
            </div>

            <div className="space-y-1.5 pt-1">
              <Label className="text-[10px] uppercase font-bold text-slate-500">Explanation <span className="text-rose-500">*</span></Label>
              <textarea
                rows={2}
                value={explanation}
                onChange={(e: any) => setExplanation(e.target.value)}
                placeholder="Giải thích vì sao đáp án đúng, trích dẫn từ khoá trong bài."
                className={`flex min-h-[60px] w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-[13px] ring-offset-white placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 ${errors['explanation'] ? 'border-rose-500 focus-visible:ring-rose-500' : ''}`}
              />
              {errors['explanation'] && <p className="text-xs text-rose-500 font-medium">{errors['explanation']}</p>}
            </div>
          </div>

          <div className="h-px bg-slate-100" />

          {/* Form Section 3 */}
          <div className="space-y-4 pt-1">
            <h4 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">Kiểm duyệt</h4>
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center space-x-2">
                <Checkbox id="isAi" checked={isAi} onCheckedChange={(val) => setIsAi(!!val)} />
                <label htmlFor="isAi" className="text-[13px] font-medium leading-none text-slate-700">
                  Do AI sinh (is_ai_generated)
                </label>
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] uppercase font-bold text-slate-500">Review status</Label>
                <Select value={reviewStatus} onValueChange={(v) => setReviewStatus(v as ReviewStatus)}>
                  <SelectTrigger className="w-32 bg-white text-[13px] h-8 border-slate-200"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending" className="text-[13px]">Chờ duyệt</SelectItem>
                    <SelectItem value="approved" className="text-[13px]">Đã duyệt</SelectItem>
                    <SelectItem value="rejected" className="text-[13px]">Từ chối</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </div>

        <div className="shrink-0 flex items-center justify-end gap-2 border-t border-slate-200 bg-white px-5 py-3 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
          <Button variant="ghost" onClick={() => onOpenChange(false)} className="text-slate-600 hover:bg-slate-100 h-8 text-[13px] px-4 rounded-md">Huỷ</Button>
          <Button onClick={submit} className="bg-slate-900 hover:bg-slate-800 text-white shadow-sm h-8 text-[13px] px-5 rounded-md">{editingItem ? 'Cập nhật' : 'Lưu câu hỏi'}</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
