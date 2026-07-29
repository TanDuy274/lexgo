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
  onEdit?: (question: Question) => void;
  onDelete?: (id: string) => void;
}

export function QuestionsTable({ questions, loading, onEdit, onDelete }: QuestionsTableProps) {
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
            <TableRow key={item.id} className="hover:bg-muted/50 transition-colors">
              <TableCell className="text-muted-foreground text-xs font-mono">{item.id.substring(0, 8)}...</TableCell>
              <TableCell className="font-medium">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
                  {item.type || (item as any).questionType?.name || 'Unknown'}
                </span>
              </TableCell>
              <TableCell className="max-w-xs truncate" title={item.content}>
                {item.content ? (
                  <span dangerouslySetInnerHTML={{ __html: item.content.substring(0, 50) + (item.content.length > 50 ? '...' : '') }} />
                ) : '-'}
              </TableCell>
              <TableCell className="text-muted-foreground">{item.partId || (item as any).part?.id || '-'}</TableCell>
              <TableCell>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                  (item.status || (item as any).reviewStatus) === 'approved' ? 'bg-green-100 text-green-800' :
                  (item.status || (item as any).reviewStatus) === 'rejected' ? 'bg-red-100 text-red-800' :
                  'bg-yellow-100 text-yellow-800'
                }`}>
                  {(item.status || (item as any).reviewStatus) || 'pending'}
                </span>
              </TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-2">
                  {onEdit && (
                    <button
                      onClick={() => onEdit(item)}
                      className="text-blue-600 hover:text-blue-800 text-xs font-medium"
                    >
                      Edit
                    </button>
                  )}
                  {onDelete && (
                    <button
                      onClick={() => onDelete(item.id)}
                      className="text-red-600 hover:text-red-800 text-xs font-medium"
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
