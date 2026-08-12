'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { fetchApi } from '@/lib/api';
import { ArrowLeft, Check, Plus, Trash2 } from 'lucide-react';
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

const labels = ['A', 'B', 'C', 'D'] as const;

type Difficulty = 'easy' | 'medium' | 'hard';
type DraftChoice = { label: string; content: string };
type DraftQuestion = {
  key: string;
  content: string;
  questionTypeId: string;
  difficulty: Difficulty;
  explanation: string;
  choices: DraftChoice[];
  correct: string;
};

const newQuestion = (qTypes: any[]): DraftQuestion => ({
  key: Math.random().toString(36).slice(2, 9),
  content: '',
  questionTypeId: qTypes.length > 0 ? String(qTypes[0].id) : '',
  difficulty: 'medium',
  explanation: '',
  choices: labels.map((label) => ({ label, content: '' })),
  correct: 'A',
});

const defaultCount = (partCode: string) => (partCode === 'PART6' || partCode === 'Part 6' ? 4 : 3);

export default function NewPassagePage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loadingTaxonomy, setLoadingTaxonomy] = useState(true);
  
  // Data from API
  const [parts, setParts] = useState<any[]>([]);
  const [passageTypes, setPassageTypes] = useState<any[]>([]);
  const [questionTypes, setQuestionTypes] = useState<any[]>([]);

  // Form State
  const [partId, setPartId] = useState('');
  const [typeId, setTypeId] = useState('');
  const [content, setContent] = useState('');
  const [transcript, setTranscript] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [questions, setQuestions] = useState<DraftQuestion[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    async function loadTaxonomy() {
      try {
        const [pData, ptData, qtData] = await Promise.all([
          fetchApi('/content-svc/taxonomy/parts').catch(() => []),
          fetchApi('/content-svc/taxonomy/passage-types').catch(() => []),
          fetchApi('/content-svc/taxonomy/question-types').catch(() => []),
        ]);
        setParts(pData);
        setPassageTypes(ptData);
        setQuestionTypes(qtData);
        
        // Default selects
        if (pData.length > 0) {
          const firstPart = pData.find((p: any) => p.passageCount > 0) || pData[0];
          setPartId(String(firstPart.id));
          setQuestions(Array.from({ length: defaultCount(firstPart.name) }, () => newQuestion(qtData)));
        }
        if (ptData.length > 0) {
          setTypeId(String(ptData[0].id));
        }
      } catch (error) {
        console.error(error);
      } finally {
        setLoadingTaxonomy(false);
      }
    }
    loadTaxonomy();
  }, []);

  const part = parts.find(p => String(p.id) === String(partId));
  const isListening = part?.skill?.toLowerCase() === 'listening';

  const patch = (key: string, data: Partial<DraftQuestion>) =>
    setQuestions((prev) => prev.map((q) => (q.key === key ? { ...q, ...data } : q)));

  const goStep2 = () => {
    const next: Record<string, string> = {};
    if (content.trim().length < 20) next['content'] = 'Nội dung passage tối thiểu 20 ký tự';
    if (isListening && !transcript.trim()) next['transcript'] = 'Bài nghe cần transcript';
    setErrors(next);
    if (Object.keys(next).length) return;
    
    setQuestions((prev) =>
      prev.length ? prev : Array.from({ length: defaultCount(part?.name || '') }, () => newQuestion(questionTypes))
    );
    setStep(2);
  };

  const submit = async () => {
    const next: Record<string, string> = {};
    questions.forEach((q, i) => {
      if (q.content.trim().length < 10) next[`q${i}-content`] = 'Nhập nội dung câu hỏi';
      if (q.choices.some((c) => !c.content.trim())) next[`q${i}-choices`] = 'Cần đủ 4 phương án';
      if (!q.explanation.trim()) next[`q${i}-exp`] = 'Cần giải thích đáp án';
    });
    setErrors(next);
    if (Object.keys(next).length) {
      alert('Còn câu hỏi chưa hợp lệ');
      return;
    }

    try {
      const passageData: any = {
        partId: Number(partId),
        typeId: Number(typeId),
      };
      if (content) passageData.content = content;
      if (transcript) passageData.transcript = transcript;
      if (audioUrl) passageData.audioUrl = audioUrl;
      if (imageUrl) passageData.imageUrl = imageUrl;

      const newPassage = await fetchApi('/content-svc/passages', {
        method: 'POST',
        body: JSON.stringify(passageData),
      });

      for (const q of questions) {
        const questionData = {
          partId: Number(partId),
          passageId: newPassage?.id,
          questionTypeId: Number(q.questionTypeId),
          content: q.content,
          difficulty: q.difficulty,
          explanation: q.explanation,
          status: 'pending',
          choices: q.choices.map((c) => ({
            label: c.label,
            content: c.content,
            isCorrect: c.label === q.correct,
          })),
        };
        await fetchApi('/content-svc/questions', {
          method: 'POST',
          body: JSON.stringify(questionData),
        });
      }

      alert(`Đã lưu thành công passage và ${questions.length} câu hỏi vào Database!`);
      window.location.href = '/admin/dashboard/content/passages';
    } catch (e: any) {
      console.error(e);
      alert(`Có lỗi xảy ra: ${e.message}`);
    }
  };

  if (loadingTaxonomy) {
    return <div className="p-10 text-center text-slate-500 animate-pulse">Đang tải cấu trúc dữ liệu...</div>;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 animate-in fade-in duration-300 pb-10">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Tạo passage mới</h2>
          <p className="mt-1 text-sm text-slate-500">Bước 1: nội dung & media · Bước 2: bộ câu hỏi gắn với passage</p>
        </div>
        <Button variant="ghost" onClick={() => window.location.href = '/admin/dashboard/content/passages'} className="h-9 px-4 text-sm text-slate-600 hover:text-slate-900 hover:bg-slate-100">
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
                    onValueChange={(val) => {
                      const v = val || '';
                      setPartId(v);
                      const selected = parts.find(p => String(p.id) === v);
                      setQuestions(
                        Array.from({ length: defaultCount(selected?.name || '') }, () => newQuestion(questionTypes))
                      );
                    }}
                  >
                    <SelectTrigger className="w-full bg-white">
                      <SelectValue placeholder="Chọn Part" />
                    </SelectTrigger>
                    <SelectContent>
                      {parts.filter(p => p.passageCount > 0).map(p => (
                        <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-slate-700">Passage type <span className="text-rose-500">*</span></Label>
                  <Select value={typeId} onValueChange={(val) => setTypeId(val || '')}>
                    <SelectTrigger className="w-full bg-white">
                      <SelectValue placeholder="Chọn Type" />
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
                  <textarea
                    rows={7}
                    value={content}
                    onChange={(e: any) => setContent(e.target.value)}
                    placeholder="Attention all staff. Beginning next Monday…"
                    className={`flex min-h-[80px] w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${errors['content'] ? 'border-rose-500 focus-visible:ring-rose-500' : ''}`}
                  />
                  {errors['content'] && <p className="text-xs text-rose-500 font-medium">{errors['content']}</p>}
                </div>

                {isListening && (
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between">
                      <Label className="text-slate-700">Transcript <span className="text-rose-500">*</span></Label>
                      <span className="text-[11px] text-slate-400">Bắt buộc với bài nghe</span>
                    </div>
                    <textarea
                      rows={4}
                      value={transcript}
                      onChange={(e: any) => setTranscript(e.target.value)}
                      placeholder="W: Are we still meeting the supplier at three?…"
                      className={`flex min-h-[80px] w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${errors['transcript'] ? 'border-rose-500 focus-visible:ring-rose-500' : ''}`}
                    />
                    {errors['transcript'] && <p className="text-xs text-rose-500 font-medium">{errors['transcript']}</p>}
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
                    <Input
                      value={audioUrl}
                      onChange={(e: any) => setAudioUrl(e.target.value)}
                      placeholder="https://.../audio.mp3"
                      className="bg-white"
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between">
                    <Label className="text-slate-700">Image URL</Label>
                    <span className="text-[11px] text-slate-400">Tuỳ chọn</span>
                  </div>
                  <Input
                    value={imageUrl}
                    onChange={(e: any) => setImageUrl(e.target.value)}
                    placeholder="https://.../image.png"
                    className="bg-white"
                  />
                </div>
              </div>
            </div>

          </div>
          
          <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/50 flex justify-end">
            <Button onClick={goStep2} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm">
              Tiếp tục · Bộ câu hỏi
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {questions.map((q, i) => (
            <div key={q.key} className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                <h3 className="font-semibold text-slate-800 text-sm">Câu {i + 1}</h3>
                {questions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setQuestions((prev) => prev.filter((x) => x.key !== q.key))}
                    className="inline-flex items-center gap-1.5 text-xs text-rose-500 hover:text-rose-700 transition-colors font-medium"
                  >
                    <Trash2 className="size-3.5" /> Xoá
                  </button>
                )}
              </div>
              <div className="p-5 space-y-5">
                <div className="grid grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <Label className="text-slate-700">Question type</Label>
                    <Select
                      value={q.questionTypeId}
                      onValueChange={(val) => patch(q.key, { questionTypeId: val || '' })}
                    >
                      <SelectTrigger className="w-full bg-white">
                        <SelectValue placeholder="Chọn loại" />
                      </SelectTrigger>
                      <SelectContent>
                        {questionTypes.map((t) => (
                          <SelectItem key={t.id} value={String(t.id)}>{t.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-slate-700">Độ khó</Label>
                    <Select
                      value={q.difficulty}
                      onValueChange={(val) => patch(q.key, { difficulty: (val as Difficulty) || 'medium' })}
                    >
                      <SelectTrigger className="w-full bg-white">
                        <SelectValue placeholder="Độ khó" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="easy">Dễ</SelectItem>
                        <SelectItem value="medium">Vừa</SelectItem>
                        <SelectItem value="hard">Khó</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-slate-700">Question content <span className="text-rose-500">*</span></Label>
                  <textarea
                    rows={2}
                    value={q.content}
                    onChange={(e: any) => patch(q.key, { content: e.target.value })}
                    placeholder="What is the main purpose of the talk?"
                    className={`flex min-h-[80px] w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${errors[`q${i}-content`] ? 'border-rose-500 focus-visible:ring-rose-500' : ''}`}
                  />
                  {errors[`q${i}-content`] && <p className="text-xs text-rose-500 font-medium">{errors[`q${i}-content`]}</p>}
                </div>

                {/* Choices Editor */}
                <div className="space-y-3 pt-2">
                  <Label className="text-slate-700">Các lựa chọn <span className="text-rose-500">*</span></Label>
                  <div className="space-y-2.5">
                    {q.choices.map(c => (
                      <div key={c.label} className="flex items-center gap-3">
                        <div className="flex items-center justify-center shrink-0">
                          <input 
                            type="radio" 
                            name={`correct-${q.key}`}
                            checked={q.correct === c.label} 
                            onChange={() => patch(q.key, { correct: c.label })} 
                            className="w-4 h-4 text-indigo-600 border-slate-300 focus:ring-indigo-600 cursor-pointer"
                          />
                        </div>
                        <div className="flex-1 flex items-center bg-white border border-slate-200 rounded-lg overflow-hidden focus-within:ring-1 focus-within:ring-indigo-500 focus-within:border-indigo-500">
                          <span className="px-3 py-2 bg-slate-50 border-r border-slate-200 text-xs font-bold text-slate-500 w-8 text-center shrink-0">
                            {c.label}
                          </span>
                          <input
                            type="text"
                            value={c.content} 
                            onChange={(e: any) => patch(q.key, {
                              choices: q.choices.map((ch) =>
                                ch.label === c.label ? { ...ch, content: e.target.value } : ch
                              ),
                            })}
                            placeholder={`Option ${c.label}`}
                            className="flex-1 w-full px-3 py-2 text-sm outline-none bg-transparent"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  {errors[`q${i}-choices`] && <p className="text-xs text-rose-500 font-medium">{errors[`q${i}-choices`]}</p>}
                </div>

                <div className="space-y-2 pt-2">
                  <Label className="text-slate-700">Explanation <span className="text-rose-500">*</span></Label>
                  <textarea
                    rows={2}
                    value={q.explanation}
                    onChange={(e: any) => patch(q.key, { explanation: e.target.value })}
                    className={`flex min-h-[80px] w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${errors[`q${i}-exp`] ? 'border-rose-500 focus-visible:ring-rose-500' : ''}`}
                  />
                  {errors[`q${i}-exp`] && <p className="text-xs text-rose-500 font-medium">{errors[`q${i}-exp`]}</p>}
                </div>
              </div>
            </div>
          ))}

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
            <Button
              variant="outline"
              onClick={() => setQuestions((prev) => [...prev, newQuestion(questionTypes)])}
              className="w-full sm:w-auto bg-white hover:bg-slate-50 text-indigo-600 border-indigo-200 hover:border-indigo-300 shadow-sm"
            >
              <Plus className="mr-1.5 size-4" /> Thêm câu hỏi
            </Button>
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <Button variant="ghost" onClick={() => setStep(1)} className="w-full sm:w-auto text-slate-600 hover:bg-slate-100">
                Quay lại
              </Button>
              <Button onClick={submit} className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm">
                Lưu passage + {questions.length} câu
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
