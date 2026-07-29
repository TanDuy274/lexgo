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
import { Test } from './tests-table';

interface TestFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingItem: Test | null;
  onSubmit: (data: Partial<Test>) => Promise<void>;
  exams: any[];
}

export function TestFormSheet({ open, onOpenChange, editingItem, onSubmit, exams }: TestFormSheetProps) {
  const [formData, setFormData] = useState<Partial<Test>>({
    title: '',
    examId: undefined,
    type: 'full',
    durationMinutes: 120,
    isAiGenerated: false,
    status: 'draft',
    questionIds: [] as string[]
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Mock available questions for the builder
  const [availableQuestions, setAvailableQuestions] = useState<any[]>([]);
  
  useEffect(() => {
    // In a real app, fetch questions from API
    // fetchApi('/content-svc/questions').then(res => setAvailableQuestions(res));
    setAvailableQuestions([
      { id: 'q1', content: 'What is the main purpose of the memo?' },
      { id: 'q2', content: 'Where is the meeting taking place?' },
      { id: 'q3', content: 'Who should the employees contact?' },
    ]);
  }, []);

  useEffect(() => {
    if (editingItem) {
      setFormData(editingItem);
    } else {
      setFormData({
        title: '',
        examId: exams?.[0]?.id || undefined,
        type: 'full',
        durationMinutes: 120,
        isAiGenerated: false,
        status: 'draft'
      });
    }
  }, [editingItem, open, exams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await onSubmit(formData);
      onOpenChange(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-3xl overflow-y-auto w-full">
        <SheetHeader>
          <SheetTitle>{editingItem ? 'Edit Test' : 'Create New Test'}</SheetTitle>
        </SheetHeader>
        
        <form onSubmit={handleSubmit} className="space-y-4 mt-6">
          <div className="space-y-2">
            <Label htmlFor="title">Title *</Label>
            <Input 
              id="title" 
              required 
              value={formData.title || ''}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="e.g. TOEIC Practice Test 1" 
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="exam">Exam *</Label>
            <select
              id="exam"
              required
              value={formData.examId || ''}
              onChange={(e) => setFormData({ ...formData, examId: parseInt(e.target.value) })}
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
            >
              <option value="">-- Select Exam --</option>
              {exams?.map((exam) => (
                <option key={exam.id} value={exam.id}>{exam.name}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="type">Test Type *</Label>
              <select
                id="type"
                required
                value={formData.type || 'full'}
                onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
              >
                <option value="full">Full Test</option>
                <option value="mini">Mini Test</option>
                <option value="part">Part Test</option>
              </select>
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="duration">Duration (mins)</Label>
              <Input 
                id="duration" 
                type="number"
                min="0"
                value={formData.durationMinutes || ''}
                onChange={(e) => setFormData({ ...formData, durationMinutes: parseInt(e.target.value) })}
                placeholder="120" 
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="status">Status</Label>
            <select
              id="status"
              value={formData.status || 'draft'}
              onChange={(e) => setFormData({ ...formData, status: e.target.value })}
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
            >
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          <div className="flex items-center space-x-2 py-2">
            <input
              type="checkbox"
              id="isAiGenerated"
              checked={formData.isAiGenerated || false}
              onChange={(e) => setFormData({ ...formData, isAiGenerated: e.target.checked })}
              className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-600"
            />
            <Label htmlFor="isAiGenerated">AI Generated Content</Label>
          </div>

          <div className="mt-8 border-t pt-6">
            <h3 className="text-lg font-medium mb-4">Test Builder (Questions)</h3>
            <div className="grid grid-cols-2 gap-6 h-[300px]">
              {/* Left side: Available */}
              <div className="border rounded-md p-4 flex flex-col bg-muted/5">
                <Label className="mb-2">Available Questions Bank</Label>
                <div className="flex-1 overflow-y-auto space-y-2">
                  {availableQuestions.filter(q => !(formData.questionIds || []).includes(q.id)).map(q => (
                    <div key={q.id} className="p-2 border rounded bg-background flex justify-between items-center text-sm">
                      <span className="truncate max-w-[200px]">{q.content}</span>
                      <Button 
                        type="button" 
                        variant="secondary" 
                        size="sm"
                        onClick={() => {
                          const current = formData.questionIds || [];
                          setFormData({ ...formData, questionIds: [...current, q.id] });
                        }}
                      >
                        Add
                      </Button>
                    </div>
                  ))}
                  {availableQuestions.filter(q => !(formData.questionIds || []).includes(q.id)).length === 0 && (
                    <p className="text-xs text-muted-foreground text-center mt-4">No questions available.</p>
                  )}
                </div>
              </div>

              {/* Right side: Selected */}
              <div className="border rounded-md p-4 flex flex-col bg-blue-50/30">
                <Label className="mb-2">Questions in Test ({formData.questionIds?.length || 0})</Label>
                <div className="flex-1 overflow-y-auto space-y-2">
                  {(formData.questionIds || []).map((id, index) => {
                    const q = availableQuestions.find(x => x.id === id);
                    return (
                      <div key={id} className="p-2 border border-blue-100 rounded bg-background flex justify-between items-center text-sm shadow-sm">
                        <span className="truncate max-w-[180px]"><span className="text-blue-500 font-bold mr-2">{index + 1}.</span> {q?.content || id}</span>
                        <Button 
                          type="button" 
                          variant="ghost" 
                          size="sm"
                          className="text-red-500 hover:text-red-700 h-7 px-2"
                          onClick={() => {
                            const current = formData.questionIds || [];
                            setFormData({ ...formData, questionIds: current.filter(x => x !== id) });
                          }}
                        >
                          Remove
                        </Button>
                      </div>
                    )
                  })}
                  {(formData.questionIds || []).length === 0 && (
                    <p className="text-xs text-muted-foreground text-center mt-4">No questions added yet. Test cannot be published.</p>
                  )}
                </div>
              </div>
            </div>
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
