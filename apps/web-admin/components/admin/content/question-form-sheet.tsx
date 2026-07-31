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
import { HelpCircle, CheckCircle, Award, FileText, CheckCircle2 } from 'lucide-react';

interface QuestionFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingItem: Question | null;
  onSubmit: (data: Partial<Question>) => Promise<void>;
  parts?: any[];
  questionTypes?: any[];
  passages?: any[];
}

export function QuestionFormSheet({ open, onOpenChange, editingItem, onSubmit, parts = [], questionTypes = [], passages = [] }: QuestionFormSheetProps) {
  const [formData, setFormData] = useState<Partial<Question> & { questionTypeId?: number | string, passageId?: string }>({
    content: '',
    partId: undefined,
    questionTypeId: undefined,
    passageId: undefined,
    difficulty: 'medium',
    explanation: '',
    choices: [
      { label: 'A', content: '', isCorrect: false },
      { label: 'B', content: '', isCorrect: false },
      { label: 'C', content: '', isCorrect: false },
      { label: 'D', content: '', isCorrect: false },
    ],
  });
  
  const [isSubmitting, setIsSubmitting] = useState(false);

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
        choices: [
          { label: 'A', content: '', isCorrect: false },
          { label: 'B', content: '', isCorrect: false },
          { label: 'C', content: '', isCorrect: false },
          { label: 'D', content: '', isCorrect: false },
        ],
      });
    }
  }, [editingItem, open, parts]);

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
                  onChange={(e) => setFormData({ ...formData, partId: e.target.value ? Number(e.target.value) : undefined })}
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
                    <Label htmlFor="passageId" className="text-xs font-medium text-slate-600">Passage Attachment</Label>
                    <select
                      id="passageId"
                      value={formData.passageId || ''}
                      onChange={(e) => setFormData({ ...formData, passageId: e.target.value || undefined })}
                      disabled={!isGroupQuestion}
                      className="flex h-9 w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-1 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                    >
                      <option value="">-- No Passage --</option>
                      {passages?.map((p) => {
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
