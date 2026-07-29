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
import { CheckCircle2 } from 'lucide-react';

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
      // Ensure we have at least 4 choices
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
      <SheetContent className="sm:max-w-xl overflow-y-auto w-full">
        <SheetHeader>
          <SheetTitle>{editingItem ? 'Edit Question' : 'Create New Question'}</SheetTitle>
        </SheetHeader>
        
        <form onSubmit={handleSubmit} className="space-y-6 mt-6">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="part">Part</Label>
              <select
                id="part"
                value={formData.partId || ''}
                onChange={(e) => setFormData({ ...formData, partId: e.target.value ? Number(e.target.value) : undefined })}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors md:text-sm"
              >
                <option value="">-- Select Part --</option>
                {parts?.map((part) => (
                  <option key={part.id} value={part.id}>{part.name}</option>
                ))}
              </select>
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="questionType">Question Type</Label>
              <select
                id="questionType"
                value={formData.questionTypeId || ''}
                onChange={(e) => setFormData({ ...formData, questionTypeId: e.target.value ? Number(e.target.value) : undefined })}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors md:text-sm"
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
              <Label htmlFor="difficulty">Difficulty</Label>
              <select
                id="difficulty"
                value={formData.difficulty || 'medium'}
                onChange={(e) => setFormData({ ...formData, difficulty: e.target.value })}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors md:text-sm"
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
                  <Label htmlFor="passageId">Passage (Optional)</Label>
                  <select
                    id="passageId"
                    value={formData.passageId || ''}
                    onChange={(e) => setFormData({ ...formData, passageId: e.target.value || undefined })}
                    disabled={!isGroupQuestion}
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors md:text-sm"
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

          <div className="space-y-2">
            <Label htmlFor="content">Question Content (HTML)</Label>
            <textarea
              id="content"
              required
              className="flex min-h-[80px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring md:text-sm"
              value={formData.content || ''}
              onChange={(e) => setFormData({ ...formData, content: e.target.value })}
              placeholder="E.g., What is the main topic of the conversation?"
            />
          </div>

          <div className="space-y-3 p-4 bg-muted/20 border rounded-lg">
            <Label className="text-base font-semibold">Answer Choices</Label>
            <p className="text-xs text-muted-foreground pb-2">Select the radio button next to the correct answer.</p>
            
            <div className="space-y-3">
              {formData.choices?.map((choice, index) => (
                <div key={index} className="flex items-center gap-3">
                  <div className="flex items-center gap-2 w-8 shrink-0">
                    <input
                      type="radio"
                      id={`choice-${index}`}
                      name="correct-choice"
                      checked={choice.isCorrect}
                      onChange={() => handleSetCorrect(index)}
                      className="w-4 h-4 text-primary cursor-pointer"
                      required
                    />
                    <Label htmlFor={`choice-${index}`} className={`font-bold text-lg cursor-pointer ${choice.isCorrect ? 'text-primary' : ''}`}>
                      {choice.label}
                    </Label>
                  </div>
                  
                  <Input
                    value={choice.content}
                    onChange={(e) => handleChoiceChange(index, e.target.value)}
                    placeholder={`Content for choice ${choice.label}...`}
                    className={`flex-1 ${choice.isCorrect ? 'border-primary ring-1 ring-primary/20' : ''}`}
                    required
                  />
                  
                  {choice.isCorrect && <CheckCircle2 className="w-5 h-5 text-primary shrink-0" />}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="explanation">Explanation (Optional)</Label>
            <textarea
              id="explanation"
              className="flex min-h-[80px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring md:text-sm"
              value={formData.explanation || ''}
              onChange={(e) => setFormData({ ...formData, explanation: e.target.value })}
              placeholder="Explain why the correct answer is correct..."
            />
          </div>

          <div className="pt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : (editingItem ? 'Save Changes' : 'Create')}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
