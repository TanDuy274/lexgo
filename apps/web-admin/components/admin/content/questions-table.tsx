'use client';

import * as React from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { CheckCircle2, XCircle } from 'lucide-react';

export type Question = {
  id: string;
  type: string;
  content?: string;
  status: string;
  partId?: number;
  difficulty?: string;
  explanation?: string;
  choices?: { label: string; content: string; isCorrect: boolean }[];
  grammarTopicIds?: number[];
  vocabTopicIds?: number[];
  questionFormatIds?: number[];
};

interface QuestionsTableProps {
  questions: Question[];
  loading: boolean;
  onView?: (question: Question) => void;
  onEdit?: (question: Question) => void;
  onDelete?: (id: string) => void;
  onReview?: (id: string, action: 'approve' | 'reject', comment?: string) => Promise<void>;
}

export function QuestionsTable({ questions, loading, onView, onEdit, onDelete, onReview }: QuestionsTableProps) {
  if (loading) {
    return <div className="p-8 text-center text-muted-foreground animate-pulse">Loading questions data...</div>;
  }

  return (
    <div className="rounded-md border bg-white shadow-sm overflow-hidden">
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow>
            <TableHead>ID</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Content</TableHead>
            <TableHead>Part ID</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {questions.map((item) => (
            <TableRow 
              key={item.id} 
              className={`hover:bg-muted/50 transition-colors ${onView ? 'cursor-pointer' : ''}`}
              onClick={() => onView?.(item)}
            >
              <TableCell className="text-muted-foreground text-xs font-mono">{item.id.substring(0, 8)}...</TableCell>
              <TableCell className="font-medium">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
                  {item.type || (item as any).questionType?.name || 'Unknown'}
                </span>
              </TableCell>
              <TableCell className="max-w-xs truncate text-slate-600 font-medium" title={item.content}>
                {item.content ? (
                  <span>{item.content.replace(/<[^>]+>/g, '').substring(0, 60) + (item.content.replace(/<[^>]+>/g, '').length > 60 ? '...' : '')}</span>
                ) : '-'}
              </TableCell>
              <TableCell>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                  Part {item.partId || (item as any).part?.id || '-'}
                </span>
              </TableCell>
              <TableCell>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                  (item.status || (item as any).reviewStatus) === 'approved' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                  (item.status || (item as any).reviewStatus) === 'rejected' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                  'bg-amber-50 text-amber-700 border-amber-200'
                }`}>
                  {(item.status || (item as any).reviewStatus) || 'pending'}
                </span>
              </TableCell>
              <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                <div className="flex justify-end items-center gap-2">
                  {/* Review actions: Approve / Reject (FR-11) */}
                  {onReview && (() => {
                    const currentStatus = item.status || (item as any).reviewStatus || 'pending';
                    const canApprove = currentStatus !== 'approved';
                    const canReject = currentStatus !== 'rejected';
                    return (
                      <>
                        {canApprove && (
                          <button
                            title="Approve question"
                            onClick={() => onReview(item.id, 'approve')}
                            className="inline-flex items-center gap-1 text-emerald-600 hover:text-emerald-800 font-semibold cursor-pointer text-xs border border-emerald-200 hover:bg-emerald-50 px-2 py-0.5 rounded transition-colors"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Approve
                          </button>
                        )}
                        {canReject && (
                          <button
                            title="Reject question"
                            onClick={() => {
                              const comment = prompt('Rejection reason (optional):');
                              if (comment === null) return; // Cancelled
                              onReview(item.id, 'reject', comment || undefined);
                            }}
                            className="inline-flex items-center gap-1 text-amber-600 hover:text-amber-800 font-semibold cursor-pointer text-xs border border-amber-200 hover:bg-amber-50 px-2 py-0.5 rounded transition-colors"
                          >
                            <XCircle className="h-3 w-3" />
                            Reject
                          </button>
                        )}
                      </>
                    );
                  })()}

                  {/* Separator */}
                  {onReview && <span className="text-slate-200">|</span>}

                  {onEdit && (
                    <button
                      onClick={() => onEdit(item)}
                      className="text-indigo-600 hover:text-indigo-900 font-semibold cursor-pointer text-sm transition-colors"
                    >
                      Edit
                    </button>
                  )}
                  {onDelete && (
                    <button
                      onClick={() => onDelete(item.id)}
                      className="text-rose-600 hover:text-rose-900 font-semibold cursor-pointer text-sm transition-colors"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
          {questions.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                No questions found.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
