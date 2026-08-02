'use client';

import * as React from 'react';
import { useState, useEffect } from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Question } from './questions-table';
import { fetchApi } from '@/lib/api';
import { HelpCircle, CheckCircle, Award, CheckCircle2, Tags } from 'lucide-react';

interface QuestionFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingItem: Question | null;
  onSubmit: (data: Partial<Question>) => Promise<void>;
  parts?: any[];
  questionTypes?: any[];
  passages?: any[];
}

/** Reusable pill-style multiselect built on native checkboxes */
function MultiTagSelect({
  id,
  items,
  selectedIds,
  onChange,
  placeholder,
}: {
  id: string;
  items: { id: number; name: string }[];
  selectedIds: number[];
  onChange: (ids: number[]) => void;
  placeholder: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const toggle = (itemId: number) => {
    if (selectedIds.includes(itemId)) {
      onChange(selectedIds.filter((x) => x !== itemId));
    } else {
      onChange([...selectedIds, itemId]);
    }
  };

  const selectedItems = items.filter((x) => selectedIds.includes(x.id));

  return (
    <div ref={ref} className="relative">
      <div
        id={id}
        onClick={() => setOpen((v) => !v)}
        className="min-h-[36px] w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-sm shadow-sm cursor-pointer transition-colors hover:bg-white focus-within:ring-1 focus-within:ring-indigo-500 focus-within:border-indigo-500 flex flex-wrap gap-1"
      >
        {selectedItems.length === 0 ? (
          <span className="text-slate-400 text-sm self-center">{placeholder}</span>
        ) : (
          selectedItems.map((item) => (
            <span
              key={item.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-100 text-indigo-700 border border-indigo-200"
            >
              {item.name}
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); toggle(item.id); }}
                className="ml-0.5 text-indigo-400 hover:text-indigo-700"
              >
                ×
              </button>
            </span>
          ))
        )}
      </div>

      {open && items.length > 0 && (
        <div className="absolute z-50 mt-1 w-full rounded-md border border-slate-200 bg-white shadow-lg max-h-52 overflow-y-auto">
          {items.map((item) => {
            const checked = selectedIds.includes(item.id);
            return (
              <label
                key={item.id}
                className="flex items-center gap-2.5 px-3 py-2 cursor-pointer text-sm hover:bg-slate-50 transition-colors"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(item.id)}
                  className="w-3.5 h-3.5 text-indigo-600 rounded border-slate-300"
                />
                <span className={checked ? 'text-indigo-700 font-medium' : 'text-slate-700'}>
                  {item.name}
                </span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function QuestionFormSheet({ open, onOpenChange, editingItem, onSubmit, parts = [], questionTypes = [], passages = [] }: QuestionFormSheetProps) {
  const [formData, setFormData] = useState<Partial<Question> & { questionTypeId?: number | string, passageId?: string, grammarTopicIds: number[], vocabTopicIds: number[], questionFormatIds: number[] }>({
    content: '',
    partId: undefined,
    questionTypeId: undefined,
    passageId: undefined,
    difficulty: 'medium',
    explanation: '',
    grammarTopicIds: [],
    vocabTopicIds: [],
    questionFormatIds: [],
    choices: [
      { label: 'A', content: '', isCorrect: false },
      { label: 'B', content: '', isCorrect: false },
      { label: 'C', content: '', isCorrect: false },
      { label: 'D', content: '', isCorrect: false },
    ],
  });

  // Taxonomy data fetched once when the sheet opens
  const [grammarTopics, setGrammarTopics] = useState<any[]>([]);
  const [vocabTopics, setVocabTopics] = useState<any[]>([]);
  const [questionFormats, setQuestionFormats] = useState<any[]>([]);
  
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fetch taxonomy lookup lists once when the sheet first opens
  useEffect(() => {
    if (!open) return;
    Promise.all([
      fetchApi('/content-svc/taxonomy/grammar-topics').catch(() => []),
      fetchApi('/content-svc/taxonomy/vocab-topics').catch(() => []),
      fetchApi('/content-svc/taxonomy/question-formats').catch(() => []),
    ]).then(([gt, vt, qf]) => {
      setGrammarTopics(Array.isArray(gt) ? gt : gt.data || []);
      setVocabTopics(Array.isArray(vt) ? vt : vt.data || []);
      setQuestionFormats(Array.isArray(qf) ? qf : qf.data || []);
    });
  }, [open]);

  useEffect(() => {
    if (editingItem) {
      const safeChoices = editingItem.choices && editingItem.choices.length > 0 
        ? [...editingItem.choices] 
        : [
            { label: 'A', content: '', isCorrect: false },
            { label: 'B', content: '', isCorrect: false },
            { label: 'C', content: '', isCorrect: false },
            { label: 'D', content: '', isCorrect: false },
          ];
          
      setFormData({
        ...editingItem,
        partId: editingItem.partId || (editingItem as any).part?.id,
        questionTypeId: (editingItem as any).questionTypeId || (editingItem as any).questionType?.id,
        passageId: (editingItem as any).passageId || (editingItem as any).passage?.id || undefined,
        grammarTopicIds: (editingItem as any).grammarTopicIds || (editingItem as any).grammarTopics?.map((t: any) => t.id) || [],
        vocabTopicIds: (editingItem as any).vocabTopicIds || (editingItem as any).vocabTopics?.map((t: any) => t.id) || [],
        questionFormatIds: (editingItem as any).questionFormatIds || (editingItem as any).questionFormats?.map((f: any) => f.id) || [],
        choices: safeChoices,
      });
    } else {
      setFormData({
        content: '',
        partId: parts?.[0]?.id || undefined,
        questionTypeId: questionTypes?.[0]?.id || undefined,
        passageId: undefined,
        difficulty: 'medium',
        explanation: '',
        grammarTopicIds: [],
        vocabTopicIds: [],
        questionFormatIds: [],
        choices: [
          { label: 'A', content: '', isCorrect: false },
          { label: 'B', content: '', isCorrect: false },
          { label: 'C', content: '', isCorrect: false },
          { label: 'D', content: '', isCorrect: false },
        ],
      });
    }
  }, [editingItem, open, parts]);

  // Filter passages by the selected part — Bug 2 fix
  const passagesForPart = passages.filter((p) => {
    if (!formData.partId) return true;
    const passagePartId = p.partId || p.part?.id;
    return passagePartId === formData.partId || passagePartId === Number(formData.partId);
  });

  const handleChoiceChange = (index: number, content: string) => {
    const newChoices = [...(formData.choices || [])];
    newChoices[index].content = content;
    setFormData({ ...formData, choices: newChoices });
  };

  const handleSetCorrect = (index: number) => {
    const newChoices = (formData.choices || []).map((choice, i) => ({
      ...choice,
      isCorrect: i === index,
    }));
    setFormData({ ...formData, choices: newChoices });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validate exactly one correct choice
    const hasCorrectChoice = formData.choices?.some(c => c.isCorrect);
    if (!hasCorrectChoice) {
      alert('Please mark exactly one choice as the correct answer.');
      return;
    }

    try {
      setIsSubmitting(true);
      
      const submitData = {
        ...formData,
        partId: formData.partId ? Number(formData.partId) : undefined,
        questionTypeId: formData.questionTypeId ? Number(formData.questionTypeId) : undefined,
        passageId: formData.passageId || undefined,
        grammarTopicIds: formData.grammarTopicIds || [],
        vocabTopicIds: formData.vocabTopicIds || [],
        questionFormatIds: formData.questionFormatIds || [],
      };
      
      await onSubmit(submitData);
      onOpenChange(false);
    } catch (error) {
      console.error('Failed to submit form:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="data-[side=right]:sm:max-w-2xl overflow-y-auto w-full border-l border-slate-200 bg-slate-50/95 backdrop-blur-md">
        <SheetHeader className="border-b pb-4 mb-6">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-tr from-indigo-500 to-indigo-600 flex items-center justify-center text-white shadow-md">
              <HelpCircle className="h-4 w-4" />
            </div>
            <div>
              <SheetTitle className="text-xl font-bold text-slate-800">
                {editingItem ? 'Edit Question Specifications' : 'Create New Question'}
              </SheetTitle>
              <p className="text-xs text-muted-foreground">Manage single or passage-nested questions and choices.</p>
            </div>
          </div>
        </SheetHeader>
        
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Classification Section */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">Classification & Context</h3>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="part" className="text-xs font-medium text-slate-600">Part Assignment *</Label>
                <select
                  id="part"
                  value={formData.partId || ''}
                  onChange={(e) => setFormData({
                    ...formData,
                    partId: e.target.value ? Number(e.target.value) : undefined,
                    // Reset passage when part changes to prevent cross-part mismatch
                    passageId: undefined,
                  })}
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-1 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                >
                  <option value="">-- Select Part --</option>
                  {parts?.map((part) => (
                    <option key={part.id} value={part.id}>{part.name}</option>
                  ))}
                </select>
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="questionType" className="text-xs font-medium text-slate-600">Question Format *</Label>
                <select
                  id="questionType"
                  value={formData.questionTypeId || ''}
                  onChange={(e) => setFormData({ ...formData, questionTypeId: e.target.value ? Number(e.target.value) : undefined })}
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-1 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                >
                  <option value="">-- Select Question Type --</option>
                  {questionTypes?.map((qt) => (
                    <option key={qt.id} value={qt.id}>{qt.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="difficulty" className="text-xs font-medium text-slate-600">Difficulty *</Label>
                <select
                  id="difficulty"
                  value={formData.difficulty || 'medium'}
                  onChange={(e) => setFormData({ ...formData, difficulty: e.target.value })}
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-1 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
              
              {(() => {
                const selectedPart = parts?.find(p => p.id === formData.partId);
                const isGroupQuestion = selectedPart && (
                  String(selectedPart.code || '').match(/part(3|4|6|7)/i) || 
                  String(selectedPart.name || '').match(/part\s*(3|4|6|7)/i)
                );
                
                return (
                  <div className={`space-y-2 ${!isGroupQuestion ? 'opacity-50 pointer-events-none' : ''}`}>
                    <Label htmlFor="passageId" className="text-xs font-medium text-slate-600">
                      Passage Attachment
                      {isGroupQuestion && passagesForPart.length === 0 && (
                        <span className="ml-1 text-amber-500">(no passages for this part)</span>
                      )}
                    </Label>
                    <select
                      id="passageId"
                      value={formData.passageId || ''}
                      onChange={(e) => setFormData({ ...formData, passageId: e.target.value || undefined })}
                      disabled={!isGroupQuestion}
                      className="flex h-9 w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-1 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                    >
                      <option value="">-- No Passage --</option>
                      {/* Bug 2 fix: only show passages belonging to the selected part */}
                      {passagesForPart.map((p) => {
                        let label = p.id.substring(0, 8);
                        if (p.content) {
                          const text = p.content.replace(/<[^>]+>/g, '').trim();
                          label = text.length > 30 ? text.substring(0, 30) + '...' : text;
                        } else if (p.audioUrl) {
                          label = 'Audio: ' + p.audioUrl.split('/').pop();
                        }
                        return <option key={p.id} value={p.id}>{label}</option>;
                      })}
                    </select>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Question Content */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">Question content</h3>
            <div className="space-y-2">
              <Label htmlFor="content" className="text-xs font-medium text-slate-600">Question Text (HTML supported) *</Label>
              <textarea
                id="content"
                required
                className="flex min-h-[90px] w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                value={formData.content || ''}
                onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                placeholder="E.g., What does the woman suggest the man do next?"
              />
            </div>
          </div>

          {/* Choices Matrix */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-1">
                <CheckCircle className="h-4 w-4 text-indigo-500" />
                Answer Choices Matrix
              </h3>
              <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
                Pick 1 Correct Option
              </span>
            </div>
            
            <div className="space-y-3 pt-2">
              {formData.choices?.map((choice, index) => (
                <div key={index} className="flex items-center gap-3">
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="radio"
                      id={`choice-${index}`}
                      name="correct-choice"
                      checked={choice.isCorrect}
                      onChange={() => handleSetCorrect(index)}
                      className="w-4 h-4 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      required
                    />
                    <Label 
                      htmlFor={`choice-${index}`} 
                      className={`font-extrabold text-sm w-4 text-center cursor-pointer transition-colors ${choice.isCorrect ? 'text-indigo-600' : 'text-slate-500'}`}
                    >
                      {choice.label}
                    </Label>
                  </div>
                  
                  <Input
                    value={choice.content}
                    onChange={(e) => handleChoiceChange(index, e.target.value)}
                    placeholder={`Content for choice ${choice.label}...`}
                    className={`flex-1 text-sm ${choice.isCorrect ? 'border-indigo-300 bg-indigo-50/10 ring-1 ring-indigo-200/50' : 'border-slate-200 bg-slate-50/30'}`}
                    required
                  />
                  
                  {choice.isCorrect && <CheckCircle2 className="w-5 h-5 text-indigo-500 shrink-0" />}
                </div>
              ))}
            </div>
          </div>

          {/* Taxonomy Labels — Bug 1 fix */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <Tags className="h-4 w-4 text-indigo-500" />
              Taxonomy Labels
              <span className="text-[10px] font-bold text-slate-400 normal-case tracking-normal ml-1">
                (used by AI analytics & skill stats)
              </span>
            </h3>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-slate-600">Grammar Topics</Label>
                <MultiTagSelect
                  id="grammarTopics"
                  items={grammarTopics}
                  selectedIds={formData.grammarTopicIds || []}
                  onChange={(ids) => setFormData({ ...formData, grammarTopicIds: ids })}
                  placeholder="Select grammar topics…"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-slate-600">Vocabulary Topics</Label>
                <MultiTagSelect
                  id="vocabTopics"
                  items={vocabTopics}
                  selectedIds={formData.vocabTopicIds || []}
                  onChange={(ids) => setFormData({ ...formData, vocabTopicIds: ids })}
                  placeholder="Select vocabulary topics…"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-slate-600">Question Formats</Label>
                <MultiTagSelect
                  id="questionFormats"
                  items={questionFormats}
                  selectedIds={formData.questionFormatIds || []}
                  onChange={(ids) => setFormData({ ...formData, questionFormatIds: ids })}
                  placeholder="Select question formats…"
                />
              </div>
            </div>
          </div>

          {/* Explanation Section */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-1">
              <Award className="h-4 w-4 text-indigo-500" />
              Explanation & Rationales
            </h3>
            <div className="space-y-2">
              <Label htmlFor="explanation" className="text-xs font-medium text-slate-600">Detailed Explanation (Optional)</Label>
              <textarea
                id="explanation"
                className="flex min-h-[90px] w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                value={formData.explanation || ''}
                onChange={(e) => setFormData({ ...formData, explanation: e.target.value })}
                placeholder="Explain the grammatical rules, keyword evidence, or logic that points to the correct answer..."
              />
            </div>
          </div>

          {/* Action buttons */}
          <div className="pt-4 border-t flex justify-end gap-3">
            <Button 
              type="button" 
              variant="outline" 
              onClick={() => onOpenChange(false)}
              className="border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </Button>
            <Button 
              type="submit" 
              disabled={isSubmitting}
              className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer"
            >
              {isSubmitting ? 'Saving...' : (editingItem ? 'Save Question' : 'Create Question')}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
