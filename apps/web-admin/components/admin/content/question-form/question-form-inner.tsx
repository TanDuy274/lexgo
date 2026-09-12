'use client';

import { useState, useEffect } from 'react';
import { Save, Loader2, Music, Image as ImageIcon, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { fetchApi } from '@/lib/api';
import { RichTextEditor } from '@/components/ui/rich-text-editor';
import { FileUpload } from '@/components/ui/file-upload';
import { Input } from '@/components/ui/input';

import { QuestionChoicesEditor, DraftChoice } from './question-choices-editor';

const emptyChoices = (count = 4): DraftChoice[] => 
  Array.from({ length: count }, (_, i) => ({ label: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i], content: '', isCorrect: i === 0 }));

type Difficulty = 'easy' | 'medium' | 'hard';
type ReviewStatus = 'pending' | 'approved' | 'rejected';

export interface QuestionFormInnerProps {
  questionId: string; // 'new' or UUID
  passageId?: string; // If this question belongs to a passage
  initialPartId?: string; // Pre-select part ID
  onSaved: (question: any, isCreateAnother: boolean) => void;
  onCancel: () => void;
  hideHeader?: boolean; // Used when rendering in a Modal
}

export function QuestionFormInner({
  questionId,
  passageId,
  initialPartId,
  onSaved,
  onCancel,
  hideHeader = false,
}: QuestionFormInnerProps) {
  const isEditing = questionId !== 'new';
  
  const [loadingTaxonomy, setLoadingTaxonomy] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  
  // Data from API
  const [parts, setParts] = useState<any[]>([]);
  const [questionTypes, setQuestionTypes] = useState<any[]>([]);
  const [grammarTopicsList, setGrammarTopicsList] = useState<any[]>([]);
  const [vocabTopicsList, setVocabTopicsList] = useState<any[]>([]);
  const [questionFormatsList, setQuestionFormatsList] = useState<any[]>([]);

  // Form State
  const [partId, setPartId] = useState(initialPartId || '');
  const [questionTypeId, setQuestionTypeId] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [content, setContent] = useState('');
  const [translation, setTranslation] = useState('');
  const [explanation, setExplanation] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [choices, setChoices] = useState<DraftChoice[]>(emptyChoices());
  const [isAi, setIsAi] = useState(false);
  const [reviewStatus, setReviewStatus] = useState<ReviewStatus>('pending');
  const [grammarTopicIds, setGrammarTopicIds] = useState<number[]>([]);
  const [vocabTopicIds, setVocabTopicIds] = useState<number[]>([]);
  const [questionFormatIds, setQuestionFormatIds] = useState<number[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  
  // Search states for tags
  const [qfSearch, setQfSearch] = useState('');
  const [gtSearch, setGtSearch] = useState('');
  const [vtSearch, setVtSearch] = useState('');

  useEffect(() => {
    async function loadData() {
      try {
        const promises: Promise<any>[] = [
          fetchApi('/content-svc/taxonomy/parts').catch(() => []),
          fetchApi('/content-svc/taxonomy/question-types').catch(() => []),
          fetchApi('/content-svc/taxonomy/grammar-topics').catch(() => []),
          fetchApi('/content-svc/taxonomy/vocab-topics').catch(() => []),
          fetchApi('/content-svc/taxonomy/question-formats').catch(() => []),
        ];
        if (isEditing) {
          promises.push(fetchApi(`/content-svc/questions/${questionId}`).catch(() => null));
        }

        const [pData, qtData, gtData, vtData, qfData, existingQuestion] = await Promise.all(promises);
        setParts(pData);
        setQuestionTypes(qtData);
        setGrammarTopicsList(gtData);
        setVocabTopicsList(vtData);
        setQuestionFormatsList(qfData);
        
        const formatMarkdownToHtml = (text: string) => {
          if (!text) return '';
          if (text.includes('<p>') || text.includes('<br>')) return text;
          let html = text;
          html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
          html = html.replace(/\((A|B|C|D)\)/g, "<strong>($1)</strong>");
          return html.split('\n').map(line => `<p>${line}</p>`).join('');
        };

        if (isEditing && existingQuestion) {
          setPartId(String(existingQuestion.part?.id || existingQuestion.partId || ''));
          setQuestionTypeId(String(existingQuestion.questionType?.id || existingQuestion.questionTypeId || ''));
          setDifficulty(existingQuestion.difficulty || 'medium');
          setContent(formatMarkdownToHtml(existingQuestion.content || ''));
          setTranslation(formatMarkdownToHtml(existingQuestion.translation || ''));
          setExplanation(formatMarkdownToHtml(existingQuestion.explanation || ''));
          setAudioUrl(existingQuestion.audioUrl || '');
          setImageUrl(existingQuestion.imageUrl || '');
          setIsAi(!!existingQuestion.isAiGenerated);
          setReviewStatus(existingQuestion.reviewStatus || existingQuestion.status || 'pending');
          setGrammarTopicIds(existingQuestion.grammarTopics?.map((t: any) => t.id) || []);
          setVocabTopicIds(existingQuestion.vocabTopics?.map((t: any) => t.id) || []);
          setQuestionFormatIds(existingQuestion.questionFormats?.map((t: any) => t.id) || []);
          
          if (existingQuestion.choices && existingQuestion.choices.length > 0) {
            setChoices(existingQuestion.choices.map((c: any) => ({ label: c.label, content: c.content, isCorrect: c.isCorrect })));
          }
        } else {
          // Default selects for new questions
          if (pData.length > 0 && !initialPartId) {
            const allowedParts = pData.filter((p: any) => ['P1', 'P2', 'P5'].includes(p.code));
            const firstPart = allowedParts.length > 0 ? allowedParts[0] : null;
            if (firstPart) setPartId(String(firstPart.id));
          }
          if (initialPartId && !isEditing) {
            const pCode = pData.find((p: any) => String(p.id) === String(initialPartId))?.code;
            if (pCode === 'P2') {
              setChoices(emptyChoices(3));
            }
          }
          if (qtData.length > 0) {
            if (initialPartId) {
              const pCode = pData.find((p: any) => String(p.id) === String(initialPartId))?.code;
              if (pCode === 'P6') {
                const fillType = qtData.find((t: any) => t.code === 'fill-blank');
                if (fillType) setQuestionTypeId(String(fillType.id));
              } else if (pCode === 'P3' || pCode === 'P4' || pCode === 'P7') {
                const groupType = qtData.find((t: any) => t.code === 'group');
                if (groupType) setQuestionTypeId(String(groupType.id));
              } else {
                setQuestionTypeId(String(qtData[0].id));
              }
            } else {
              setQuestionTypeId(String(qtData[0].id));
            }
          }
        }
      } catch (error) {
        console.error(error);
      } finally {
        setLoadingTaxonomy(false);
      }
    }
    loadData();
  }, [isEditing, questionId, initialPartId]);

  const part = parts.find(p => String(p.id) === String(partId));
  const isPart1 = part?.code === 'P1';

  const toggleArrayItem = (setter: React.Dispatch<React.SetStateAction<number[]>>, id: number) => {
    setter(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const submit = async (createAnother = false) => {
    const next: Record<string, string> = {};
    if (content.trim().length < 5) next['content'] = 'Nội dung câu hỏi quá ngắn';
    if (choices.some((c) => !c.content.trim())) next['choices'] = `Cần nhập đủ ${choices.length} phương án`;
    setErrors(next);
    if (Object.keys(next).length) {
      alert('Vui lòng kiểm tra lại các trường bắt buộc');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        partId: Number(partId),
        passageId: passageId || null,
        questionTypeId: Number(questionTypeId),
        content: content.trim(),
        translation: translation.trim() || null,
        audioUrl: audioUrl.trim() || null,
        imageUrl: imageUrl.trim() || null,
        difficulty,
        explanation: explanation.trim() || null,
        isAiGenerated: isAi,
        status: reviewStatus,
        grammarTopicIds,
        vocabTopicIds,
        questionFormatIds,
        choices: choices.map((c) => ({
          label: c.label,
          content: c.content.trim(),
          isCorrect: !!c.isCorrect,
        })),
      };

      let resultQuestion;

      if (isEditing) {
        resultQuestion = await fetchApi(`/content-svc/questions/${questionId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload)
        });
        
        if (reviewStatus && reviewStatus !== 'pending') {
          await fetchApi(`/content-svc/questions/${questionId}/review`, {
            method: 'PATCH',
            body: JSON.stringify({ status: reviewStatus })
          }).catch(e => console.error("Không thể cập nhật trạng thái:", e));
        }
      } else {
        const created = await fetchApi('/content-svc/questions', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        resultQuestion = created;
        
        if (reviewStatus && reviewStatus !== 'pending' && created?.id) {
          await fetchApi(`/content-svc/questions/${created.id}/review`, {
            method: 'PATCH',
            body: JSON.stringify({ status: reviewStatus })
          }).catch(e => console.error("Không thể cập nhật trạng thái:", e));
        }
      }

      if (createAnother) {
        setContent('');
        setTranslation('');
        setExplanation('');
        setAudioUrl('');
        setImageUrl('');
        setChoices(emptyChoices());
        setGrammarTopicIds([]);
        setVocabTopicIds([]);
        setQuestionFormatIds([]);
        setQfSearch('');
        setGtSearch('');
        setVtSearch('');
        if (!hideHeader) window.scrollTo({ top: 0, behavior: 'smooth' });
        // Trigger saved event (parent can refresh list), but we keep form open
        onSaved(resultQuestion, true); 
      } else {
        onSaved(resultQuestion, false);
      }
    } catch (e: any) {
      alert(`Có lỗi xảy ra: ${e.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredQf = questionFormatsList.filter(i => i.name.toLowerCase().includes(qfSearch.toLowerCase()));
  const filteredGt = grammarTopicsList.filter(i => i.name.toLowerCase().includes(gtSearch.toLowerCase()));
  const filteredVt = vocabTopicsList.filter(i => i.name.toLowerCase().includes(vtSearch.toLowerCase()));

  if (loadingTaxonomy) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-slate-300" />
      </div>
    );
  }

  return (
    <div className={`space-y-6 animate-in fade-in duration-300 pb-10 ${hideHeader ? '' : 'mx-auto max-w-4xl'}`}>
      
      {!hideHeader && (
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">{isEditing ? "Chỉnh sửa câu hỏi" : "Tạo câu hỏi"}</h2>
            <p className="mt-1 text-sm text-slate-500">
              {passageId ? "Thuộc passage" : "Dành cho Part 1, 2, 5"}
            </p>
          </div>
          <Button variant="ghost" onClick={onCancel} className="h-9 px-4 text-sm text-slate-600 hover:text-slate-900 hover:bg-slate-100">
             Hủy
          </Button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/50">
          <h3 className="font-semibold text-slate-800">Thông tin chung</h3>
        </div>
        <div className="p-5 space-y-8">
          
          {/* Phân loại */}
          <div>
            <div className="grid grid-cols-2 gap-5">
              <div className="space-y-2">
                <Label className="text-slate-700">Part <span className="text-rose-500">*</span></Label>
                <Select
                  value={partId}
                  disabled={!!passageId || !!initialPartId} // Lock if it belongs to a passage
                  onValueChange={(val) => {
                    setPartId(val as string);
                    const selectedPart = parts.find(p => String(p.id) === val);
                    if (selectedPart?.code === 'P1' || selectedPart?.code === 'P2') {
                      const singleType = questionTypes.find(t => t.code === 'single');
                      if (singleType) setQuestionTypeId(String(singleType.id));
                    } else if (selectedPart?.code === 'P5') {
                      const fillType = questionTypes.find(t => t.code === 'fill-blank');
                      if (fillType) setQuestionTypeId(String(fillType.id));
                    }
                  }}
                >
                  <SelectTrigger className="w-full bg-white">
                    <SelectValue placeholder="Chọn Part">
                      {partId ? parts?.find(p => String(p.id) === String(partId))?.name || partId : "Chọn Part"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {parts
                      .filter(p => passageId ? true : ['P1', 'P2', 'P5'].includes(p.code))
                      .map(p => (
                        <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-slate-700">Question type <span className="text-rose-500">*</span></Label>
                <Select value={questionTypeId} onValueChange={(val) => setQuestionTypeId(val as string)}>
                  <SelectTrigger className="w-full bg-white">
                    <SelectValue placeholder="Chọn loại">
                      {questionTypeId ? questionTypes?.find(t => String(t.id) === String(questionTypeId))?.name || questionTypeId : "Chọn loại"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {questionTypes.map(t => (
                      <SelectItem key={t.id} value={String(t.id)}>{t.code} · {t.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-slate-700">Độ khó <span className="text-rose-500">*</span></Label>
                <Select value={difficulty} onValueChange={(val) => setDifficulty(val as Difficulty)}>
                  <SelectTrigger className="w-full bg-white">
                    <SelectValue>
                      {difficulty === 'easy' ? 'Dễ' : difficulty === 'hard' ? 'Khó' : 'Trung bình'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="easy">Dễ</SelectItem>
                    <SelectItem value="medium">Trung bình</SelectItem>
                    <SelectItem value="hard">Khó</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-slate-700">Trạng thái duyệt</Label>
                <Select value={reviewStatus} onValueChange={(val) => setReviewStatus(val as ReviewStatus)}>
                  <SelectTrigger className="w-full bg-white">
                    <SelectValue>
                      {reviewStatus === 'pending' ? 'Chờ duyệt' : reviewStatus === 'approved' ? 'Đã duyệt' : 'Từ chối'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Chờ duyệt</SelectItem>
                    <SelectItem value="approved">Đã duyệt</SelectItem>
                    <SelectItem value="rejected">Từ chối</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Tags */}
          <div>
            <h4 className="text-sm font-semibold text-slate-700 mb-4 pb-2 border-b border-slate-100">Tags Phân Loại</h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Question Formats */}
              <div className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-100 flex flex-col">
                <Label className="text-slate-800 font-medium border-b border-slate-200 pb-2 flex">Kỹ năng / Format</Label>
                <Input 
                  placeholder="Tìm format..." 
                  value={qfSearch} 
                  onChange={e => setQfSearch(e.target.value)} 
                  className="h-8 text-xs bg-white" 
                />
                <div className="flex flex-col gap-2.5 overflow-y-auto pr-2 custom-scrollbar flex-1" style={{ maxHeight: '200px' }}>
                  {filteredQf.map(item => (
                    <div key={item.id} className="flex items-start space-x-2">
                      <Checkbox 
                        id={`qf-${item.id}`} 
                        checked={questionFormatIds.includes(item.id)}
                        onCheckedChange={() => toggleArrayItem(setQuestionFormatIds, item.id)}
                        className="mt-0.5"
                      />
                      <label htmlFor={`qf-${item.id}`} className="text-sm text-slate-600 leading-none cursor-pointer">
                        {item.name}
                      </label>
                    </div>
                  ))}
                  {filteredQf.length === 0 && <span className="text-xs text-slate-400">Không tìm thấy</span>}
                </div>
              </div>

              {/* Grammar Topics */}
              <div className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-100 flex flex-col">
                <Label className="text-slate-800 font-medium border-b border-slate-200 pb-2 flex">Chủ điểm Ngữ pháp</Label>
                <Input 
                  placeholder="Tìm chủ điểm..." 
                  value={gtSearch} 
                  onChange={e => setGtSearch(e.target.value)} 
                  className="h-8 text-xs bg-white" 
                />
                <div className="flex flex-col gap-2.5 overflow-y-auto pr-2 custom-scrollbar flex-1" style={{ maxHeight: '200px' }}>
                  {filteredGt.map(item => (
                    <div key={item.id} className="flex items-start space-x-2">
                      <Checkbox 
                        id={`gt-${item.id}`} 
                        checked={grammarTopicIds.includes(item.id)}
                        onCheckedChange={() => toggleArrayItem(setGrammarTopicIds, item.id)}
                        className="mt-0.5"
                      />
                      <label htmlFor={`gt-${item.id}`} className="text-sm text-slate-600 leading-none cursor-pointer">
                        {item.name}
                      </label>
                    </div>
                  ))}
                  {filteredGt.length === 0 && <span className="text-xs text-slate-400">Không tìm thấy</span>}
                </div>
              </div>

              {/* Vocab Topics */}
              <div className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-100 flex flex-col">
                <Label className="text-slate-800 font-medium border-b border-slate-200 pb-2 flex">Chủ điểm Từ vựng</Label>
                <Input 
                  placeholder="Tìm chủ đề..." 
                  value={vtSearch} 
                  onChange={e => setVtSearch(e.target.value)} 
                  className="h-8 text-xs bg-white" 
                />
                <div className="flex flex-col gap-2.5 overflow-y-auto pr-2 custom-scrollbar flex-1" style={{ maxHeight: '200px' }}>
                  {filteredVt.map(item => (
                    <div key={item.id} className="flex items-start space-x-2">
                      <Checkbox 
                        id={`vt-${item.id}`} 
                        checked={vocabTopicIds.includes(item.id)}
                        onCheckedChange={() => toggleArrayItem(setVocabTopicIds, item.id)}
                        className="mt-0.5"
                      />
                      <label htmlFor={`vt-${item.id}`} className="text-sm text-slate-600 leading-none cursor-pointer">
                        {item.name}
                      </label>
                    </div>
                  ))}
                  {filteredVt.length === 0 && <span className="text-xs text-slate-400">Không tìm thấy</span>}
                </div>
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
                </div>
                <div className={errors['content'] ? 'ring-2 ring-rose-500 ring-offset-2 rounded-md' : ''}>
                  <RichTextEditor
                    value={content}
                    onChange={setContent}
                    placeholder="Nhập nội dung câu hỏi..."
                  />
                </div>
                {errors['content'] && <p className="text-xs text-rose-500 font-medium mt-2">{errors['content']}</p>}
              </div>

              {/* Translation */}
              <div className="space-y-2">
                <Label className="text-slate-700">Dịch nghĩa (Tùy chọn)</Label>
                <RichTextEditor
                  value={translation}
                  onChange={setTranslation}
                  placeholder="Nhập phần dịch nghĩa cho câu hỏi..."
                />
              </div>

              {/* Media for Standalone Questions only */}
              {!passageId && isPart1 && (
                <div className="space-y-2">
                  <Label className="text-slate-700 flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-slate-400" />
                    Hình ảnh (Part 1)
                  </Label>
                  <FileUpload
                    folder="questions"
                    accept="image/*"
                    onUploadComplete={(url) => setImageUrl(url)}
                    label="Tải ảnh lên"
                  />
                  {imageUrl && (
                    <div className="mt-2">
                      <img src={imageUrl} alt="Uploaded" className="max-h-40 rounded border" />
                    </div>
                  )}
                </div>
              )}

              {!passageId && part?.code !== 'P5' && (
                <div className="space-y-2">
                  <Label className="text-slate-700 flex items-center gap-2">
                    <Music className="h-4 w-4 text-slate-400" />
                    Audio (Tùy chọn)
                  </Label>
                  <FileUpload
                    folder="questions"
                    accept="audio/*"
                    onUploadComplete={(url) => setAudioUrl(url)}
                    label="Tải file âm thanh"
                  />
                  {audioUrl && (
                    <div className="mt-2">
                      <audio controls src={audioUrl} className="w-full max-w-md h-10" />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Lựa chọn */}
          <QuestionChoicesEditor
            choices={choices}
            setChoices={setChoices}
            errors={errors}
            isPart1={isPart1 || false}
          />
          {/* Giải thích */}
          <div>
            <h4 className="text-sm font-semibold text-slate-700 mb-4 pb-2 border-b border-slate-100">Giải thích</h4>
            <div className="space-y-2">
              <RichTextEditor
                value={explanation}
                onChange={setExplanation}
                placeholder="Nhập giải thích cho câu hỏi này..."
              />
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="flex justify-end gap-3 pt-4">
        <Button variant="outline" onClick={onCancel} className="min-w-[100px]">
          Hủy
        </Button>
        {!isEditing && (
          <Button 
            variant="outline"
            onClick={() => submit(true)} 
            disabled={submitting}
            className="text-indigo-600 border-indigo-200 hover:bg-indigo-50"
          >
            Lưu & Thêm câu khác
          </Button>
        )}
        <Button 
          onClick={() => submit(false)} 
          disabled={submitting}
          className="bg-indigo-600 hover:bg-indigo-700 text-white min-w-[120px]"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
          {submitting ? 'Đang lưu...' : 'Lưu câu hỏi'}
        </Button>
      </div>
    </div>
  );
}
