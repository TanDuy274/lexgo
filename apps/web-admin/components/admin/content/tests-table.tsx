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

export type Test = {
  id: string;
  title: string;
  examId: number;
  type: string;
  totalQuestions?: number;
  durationMinutes?: number;
  isAiGenerated: boolean;
  status: string;
  questionIds?: string[];
};

interface TestsTableProps {
  tests: Test[];
  loading: boolean;
  onView?: (test: Test) => void;
  onEdit?: (test: Test) => void;
  onDelete?: (id: string) => void;
}

export function TestsTable({ tests, loading, onView, onEdit, onDelete }: TestsTableProps) {
  if (loading) {
    return <div className="p-8 text-center text-muted-foreground animate-pulse">Loading tests data...</div>;
  }

  return (
    <div className="rounded-md border bg-white shadow-sm overflow-hidden">
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow>
            <TableHead>ID</TableHead>
            <TableHead>Title</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Duration</TableHead>
            <TableHead>Questions</TableHead>
            <TableHead>AI Gen</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tests.map((item) => (
            <TableRow 
              key={item.id} 
              className={`hover:bg-muted/50 transition-colors ${onView ? 'cursor-pointer' : ''}`}
              onClick={() => onView?.(item)}
            >
              <TableCell className="text-muted-foreground text-xs font-mono">{item.id.substring(0, 8)}...</TableCell>
              <TableCell className="font-semibold text-slate-800">{item.title}</TableCell>
              <TableCell>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 capitalize">
                  {item.type?.replace('_', ' ')}
                </span>
              </TableCell>
              <TableCell className="text-slate-600 font-medium">{item.durationMinutes ? `${item.durationMinutes} mins` : '-'}</TableCell>
              <TableCell>
                <span className="font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100 text-xs">
                  {item.totalQuestions || 0} qs
                </span>
              </TableCell>
              <TableCell>
                {item.isAiGenerated ? (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200/50">Yes</span>
                ) : (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200/40">No</span>
                )}
              </TableCell>
              <TableCell>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                  item.status === 'published' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                  item.status === 'archived' ? 'bg-slate-50 text-slate-500 border-slate-200' :
                  'bg-amber-50 text-amber-700 border-amber-200'
                }`}>
                  {item.status || 'draft'}
                </span>
              </TableCell>
              <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                <div className="flex justify-end gap-3">
                  <button 
                    onClick={() => onEdit?.(item)} 
                    className="text-indigo-600 hover:text-indigo-900 font-semibold cursor-pointer text-sm transition-colors"
                  >
                    Edit
                  </button>
                  <button 
                    onClick={() => onDelete?.(item.id)} 
                    className="text-rose-600 hover:text-rose-900 font-semibold cursor-pointer text-sm transition-colors"
                  >
                    Delete
                  </button>
                </div>
              </TableCell>
            </TableRow>
          ))}
          {tests.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                No tests found.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
