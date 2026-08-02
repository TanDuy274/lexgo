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
import { fetchApi } from '@/lib/api';
import {
  ArrowUp,
  ArrowDown,
  Search,
  Trash,
  Plus,
  Filter,
  Sparkles,
  CheckCircle,
  HelpCircle,
} from 'lucide-react';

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
    type: 'full_test',
    durationMinutes: 120,
    isAiGenerated: false,
    status: 'draft',
    questionIds: [] as string[]
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const [availableQuestions, setAvailableQuestions] = useState<any[]>([]);
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [partFilter, setPartFilter] = useState('');

  // Server-side search: re-query every time search/part filter changes.
  // Questions already added to the test are merged into the pool so their
  // details remain available even if they don't match the current search.
  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ limit: '50' });
      if (searchTerm.trim()) params.set('search', searchTerm.trim());
      if (partFilter) params.set('partId', partFilter);

      setIsLoadingQuestions(true);
      fetchApi(`/content-svc/questions?${params.toString()}`)
        .then((res: any) => {
          const fetched: any[] = res.data || res || [];
          // Merge with questions already in test so their metadata stays available
          setAvailableQuestions((prev) => {
            const selectedIds = new Set(formData.questionIds || []);
            const kept = prev.filter((q) => selectedIds.has(q.id));
            const merged = [...kept];
            fetched.forEach((q) => {
              if (!merged.some((x) => x.id === q.id)) merged.push(q);
            });
            return merged;
          });
        })
        .catch((err) => {
          if (!controller.signal.aborted) console.error('Failed to fetch questions for builder', err);
        })
        .finally(() => setIsLoadingQuestions(false));
    }, 300); // 300 ms debounce

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, searchTerm, partFilter]);

  // Load detailed test information (including questions relation) when editing
  useEffect(() => {
    const loadTestDetails = async () => {
      if (open && editingItem?.id) {
        try {
          const detail = await fetchApi(`/content-svc/tests/${editingItem.id}`);
          const qIds = (detail.questions || []).map((q: any) => q.id || q.questionId);
          
          setFormData({
            ...detail,
            questionIds: qIds,
          });

          // Hydrate available questions pool so their details are visible
          setAvailableQuestions((prev) => {
            const pool = [...prev];
            (detail.questions || []).forEach((q: any) => {
              if (!pool.some((x) => x.id === q.id)) {
                pool.push(q);
              }
            });
            return pool;
          });
        } catch (error) {
          console.error('Failed to fetch test details', error);
          setFormData(editingItem);
        }
      } else if (open) {
        setFormData({
          title: '',
          examId: exams?.[0]?.id || undefined,
          type: 'full_test',
          durationMinutes: 120,
          isAiGenerated: false,
          status: 'draft',
          questionIds: [] as string[]
        });
      }
    };
    loadTestDetails();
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

  // Reordering control
  const moveQuestion = (index: number, direction: 'up' | 'down') => {
    const current = [...(formData.questionIds || [])];
    if (direction === 'up' && index > 0) {
      const temp = current[index];
      current[index] = current[index - 1];
      current[index - 1] = temp;
    } else if (direction === 'down' && index < current.length - 1) {
      const temp = current[index];
      current[index] = current[index + 1];
      current[index + 1] = temp;
    }
    setFormData({ ...formData, questionIds: current });
  };

  // Filter: server already applied search/part — only exclude questions already added to the test.
  const filteredAvailable = availableQuestions.filter((q) => {
    return !(formData.questionIds || []).includes(q.id);
  });

  // Get Difficulty Badge styling
  const getDifficultyBadge = (difficulty?: string) => {
    switch (difficulty?.toLowerCase()) {
      case 'easy':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200/50';
      case 'hard':
        return 'bg-rose-50 text-rose-700 border-rose-200/50';
      case 'medium':
      default:
        return 'bg-amber-50 text-amber-700 border-amber-200/50';
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="data-[side=right]:sm:max-w-4xl overflow-y-auto w-full border-l border-slate-200 bg-slate-50/95 backdrop-blur-md">
        <SheetHeader className="border-b pb-4 mb-6">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-tr from-indigo-500 to-indigo-600 flex items-center justify-center text-white shadow-md">
              <CheckCircle className="h-4 w-4" />
            </div>
            <div>
              <SheetTitle className="text-xl font-bold text-slate-800">
                {editingItem ? 'Edit Test Specification' : 'Create New Test Specification'}
              </SheetTitle>
              <p className="text-xs text-muted-foreground">Specify parameters, configure settings and attach questions.</p>
            </div>
          </div>
        </SheetHeader>
        
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Metadata Section */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">General Information</h3>
            
            <div className="space-y-2">
              <Label htmlFor="title" className="text-xs font-medium text-slate-600">Test Title *</Label>
              <Input 
                id="title" 
                required 
                value={formData.title || ''}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="e.g. TOEIC Practice Test 1" 
                className="bg-slate-50/50 border-slate-200 focus:bg-white transition-colors"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="exam" className="text-xs font-medium text-slate-600">Target Exam *</Label>
                <select
                  id="exam"
                  required
                  value={formData.examId || ''}
                  onChange={(e) => setFormData({ ...formData, examId: parseInt(e.target.value) })}
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-1 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                >
                  <option value="">-- Select Exam --</option>
                  {exams?.map((exam) => (
                    <option key={exam.id} value={exam.id}>{exam.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="type" className="text-xs font-medium text-slate-600">Test Type *</Label>
                <select
                  id="type"
                  required
                  value={formData.type || 'full_test'}
                  onChange={(e) => setFormData({ ...formData, type: e.target.value as any })}
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-1 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                >
                  <option value="full_test">Full Test</option>
                  <option value="mini_test">Mini Test</option>
                  <option value="part_practice">Part Test</option>
                </select>
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="duration" className="text-xs font-medium text-slate-600">Duration (Minutes)</Label>
                <Input 
                  id="duration" 
                  type="number"
                  min="0"
                  value={formData.durationMinutes || ''}
                  onChange={(e) => setFormData({ ...formData, durationMinutes: parseInt(e.target.value) })}
                  placeholder="120" 
                  className="bg-slate-50/50 border-slate-200 focus:bg-white transition-colors"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div className="space-y-2">
                <Label htmlFor="status" className="text-xs font-medium text-slate-600">Publication Status</Label>
                <select
                  id="status"
                  value={formData.status || 'draft'}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-1 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                >
                  <option value="draft">Draft (Editing)</option>
                  <option value="published">Published (Visible to Students)</option>
                  <option value="archived">Archived</option>
                </select>
              </div>

              <div className="flex items-center space-x-3 pt-6 pl-1">
                <div className="flex items-center h-5">
                  <input
                    type="checkbox"
                    id="isAiGenerated"
                    checked={formData.isAiGenerated || false}
                    onChange={(e) => setFormData({ ...formData, isAiGenerated: e.target.checked })}
                    className="h-4.5 w-4.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                </div>
                <div className="text-sm">
                  <Label htmlFor="isAiGenerated" className="font-medium text-slate-700 flex items-center gap-1 cursor-pointer">
                    <Sparkles className="h-4 w-4 text-purple-500" />
                    AI Generated Content
                  </Label>
                  <p className="text-xs text-slate-400">Mark this test as synthesized by an AI Agent.</p>
                </div>
              </div>
            </div>
          </div>

          {/* Test Builder Section */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">Test Builder (Questions Assignment)</h3>
              <span className="text-xs font-semibold bg-indigo-50 text-indigo-600 px-2.5 py-1 rounded-full border border-indigo-100">
                {formData.questionIds?.length || 0} Questions Selected
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-[460px]">
              {/* Left Side: Available Questions Bank */}
              <div className="border border-slate-100 rounded-xl flex flex-col bg-slate-50/30 overflow-hidden">
                <div className="p-3 bg-slate-50 border-b border-slate-100 space-y-2">
                  <span className="text-xs font-bold text-slate-600 uppercase tracking-wide flex items-center gap-1">
                    <Filter className="h-3 w-3 text-indigo-500" />
                    Available Questions Bank
                  </span>
                  
                  {/* Search and filter tools */}
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                      <Input 
                        placeholder="Search question content..." 
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="pl-8 h-8 text-xs bg-white border-slate-200 focus-visible:ring-1 focus-visible:ring-indigo-500"
                      />
                    </div>
                    
                    <select
                      value={partFilter}
                      onChange={(e) => setPartFilter(e.target.value)}
                      className="h-8 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="">All Parts</option>
                      {[1, 2, 3, 4, 5, 6, 7].map(num => (
                        <option key={num} value={String(num)}>Part {num}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  {isLoadingQuestions && (
                    <div className="text-center py-6 text-slate-400 text-xs animate-pulse">Searching...</div>
                  )}
                  {!isLoadingQuestions && filteredAvailable.map((q) => (
                    <div 
                      key={q.id} 
                      className="p-3 border border-slate-100 rounded-lg bg-white flex flex-col justify-between gap-2 shadow-xs hover:border-slate-300 transition-colors"
                    >
                      <div className="text-xs text-slate-700 font-medium line-clamp-3 leading-relaxed">
                        {q.content || <span className="italic text-slate-400">(Audio/No text content)</span>}
                      </div>
                      
                      <div className="flex justify-between items-center mt-1 pt-1.5 border-t border-slate-50">
                        <div className="flex gap-1.5 items-center">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-600 border border-indigo-100">
                            Part {q.part?.id || q.partId || q.part?.code || 'N/A'}
                          </span>
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border ${getDifficultyBadge(q.difficulty)}`}>
                            {q.difficulty || 'medium'}
                          </span>
                        </div>
                        
                        <Button 
                          type="button" 
                          variant="outline" 
                          size="sm"
                          className="h-7 text-xs border-indigo-200 text-indigo-600 hover:bg-indigo-50 cursor-pointer px-3"
                          onClick={() => {
                            const current = formData.questionIds || [];
                            setFormData({ ...formData, questionIds: [...current, q.id] });
                          }}
                        >
                          <Plus className="h-3 w-3 mr-1" />
                          Add
                        </Button>
                      </div>
                    </div>
                  ))}
                  
                  {!isLoadingQuestions && filteredAvailable.length === 0 && (
                    <div className="text-center py-12 text-slate-400">
                      <HelpCircle className="h-8 w-8 mx-auto text-slate-300 mb-2" />
                      <p className="text-xs">No matching questions found.</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Side: Questions in Test */}
              <div className="border border-indigo-100 rounded-xl flex flex-col bg-indigo-50/15 overflow-hidden">
                <div className="p-3 bg-indigo-50/40 border-b border-indigo-100/50 flex justify-between items-center">
                  <span className="text-xs font-bold text-indigo-900 uppercase tracking-wide flex items-center gap-1">
                    <CheckCircle className="h-3.5 w-3.5 text-indigo-600" />
                    Selected Sequence
                  </span>
                  <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100/50 px-2 py-0.5 rounded-md">
                    Order Matrix
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  {(formData.questionIds || []).map((id, index) => {
                    const q = availableQuestions.find((x) => x.id === id);
                    return (
                      <div 
                        key={id} 
                        className="p-3 border border-indigo-100/60 rounded-lg bg-white flex items-center justify-between gap-3 shadow-xs hover:shadow-sm transition-all"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-xs font-extrabold text-indigo-600 bg-indigo-50 rounded h-5 w-5 flex items-center justify-center border border-indigo-100">
                              {index + 1}
                            </span>
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                              Part {q?.part?.id || q?.partId || q?.part?.code || 'N/A'}
                            </span>
                          </div>
                          <div className="text-xs text-slate-700 font-medium line-clamp-2 pr-1">
                            {q?.content || <span className="italic text-slate-400">(Loaded ID: {id.substring(0, 8)}...)</span>}
                          </div>
                        </div>
                        
                        <div className="flex items-center gap-1.5">
                          {/* Reordering Up/Down controls */}
                          <div className="flex flex-col gap-0.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={index === 0}
                              className="h-6 w-6 p-0 hover:bg-slate-100 text-slate-500 disabled:opacity-30"
                              onClick={() => moveQuestion(index, 'up')}
                            >
                              <ArrowUp className="h-3 w-3" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={index === (formData.questionIds || []).length - 1}
                              className="h-6 w-6 p-0 hover:bg-slate-100 text-slate-500 disabled:opacity-30"
                              onClick={() => moveQuestion(index, 'down')}
                            >
                              <ArrowDown className="h-3 w-3" />
                            </Button>
                          </div>

                          {/* Delete control */}
                          <Button 
                            type="button" 
                            variant="ghost" 
                            size="sm"
                            className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 h-8 w-8 p-0 cursor-pointer rounded-lg border border-transparent hover:border-rose-100"
                            onClick={() => {
                              const current = formData.questionIds || [];
                              setFormData({ ...formData, questionIds: current.filter((x) => x !== id) });
                            }}
                          >
                            <Trash className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                  
                  {(formData.questionIds || []).length === 0 && (
                    <div className="text-center py-16 text-indigo-400">
                      <HelpCircle className="h-8 w-8 mx-auto text-indigo-300 mb-2 animate-bounce" />
                      <p className="text-xs font-semibold">Your test is empty!</p>
                      <p className="text-[10px] text-slate-400 mt-1">Select questions from the bank on the left.</p>
                    </div>
                  )}
                </div>
              </div>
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
              {isSubmitting ? 'Saving...' : (editingItem ? 'Save Specification' : 'Create Test')}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
