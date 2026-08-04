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
import { Button } from '@/components/ui/button';
import { ClipboardList, Eye, Pencil, Trash2 } from 'lucide-react';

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
  exams?: any[];
  onView?: (test: Test) => void;
  onEdit?: (test: Test) => void;
  onDelete?: (id: string) => void;
}

const STATUS_STYLES: Record<string, string> = {
  published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  archived:  'bg-slate-50 text-slate-500 border-slate-200',
  draft:     'bg-amber-50 text-amber-700 border-amber-200',
};

const TYPE_LABELS: Record<string, string> = {
  full_test:     'Full Test',
  mini_test:     'Mini Test',
  part_practice: 'Part Practice',
};

export function TestsTable({ tests, loading, exams = [], onView, onEdit, onDelete }: TestsTableProps) {
  const examMap = React.useMemo(
    () => new Map(exams.map((e) => [Number(e.id), e.name as string])),
    [exams],
  );

  if (loading) {
    return (
      <div className="rounded-lg border bg-white shadow-sm overflow-hidden">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              {['Title', 'Exam', 'Type', 'Duration', 'Questions', 'Status', 'Actions'].map((h) => (
                <TableHead key={h} className={h === 'Actions' ? 'text-right' : ''}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {[1, 2, 3, 4].map((n) => (
              <TableRow key={n}>
                {Array.from({ length: 7 }).map((_, i) => (
                  <TableCell key={i}>
                    <div className="h-4 bg-slate-100 rounded animate-pulse" style={{ width: i === 0 ? '60%' : '80%' }} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  }

  return (
    <div className="rounded-lg border bg-white shadow-sm overflow-hidden">
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow>
            <TableHead>Title</TableHead>
            <TableHead>Exam</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Duration</TableHead>
            <TableHead>Questions</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tests.map((item) => (
            <TableRow
              key={item.id}
              className={`hover:bg-muted/40 transition-colors ${onView ? 'cursor-pointer' : ''}`}
              onClick={() => onView?.(item)}
            >
              {/* Title */}
              <TableCell>
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 rounded-md bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
                    <ClipboardList className="h-3.5 w-3.5 text-indigo-500" />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800 text-sm leading-tight">{item.title}</p>
                    <p className="text-[10px] text-slate-400 font-mono">{item.id.substring(0, 8)}…</p>
                  </div>
                </div>
              </TableCell>

              {/* Exam */}
              <TableCell className="text-sm text-slate-600">
                {examMap.get(Number(item.examId)) ?? `Exam #${item.examId}`}
              </TableCell>

              {/* Type */}
              <TableCell>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-100">
                  {TYPE_LABELS[item.type] ?? item.type}
                </span>
              </TableCell>

              {/* Duration */}
              <TableCell className="text-slate-600 text-sm">
                {item.durationMinutes ? `${item.durationMinutes} min` : '—'}
              </TableCell>

              {/* Questions count */}
              <TableCell>
                <span className="font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100 text-xs">
                  {item.totalQuestions ?? 0}
                </span>
              </TableCell>

              {/* Status badge */}
              <TableCell>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${STATUS_STYLES[item.status] ?? STATUS_STYLES.draft}`}>
                  {item.status || 'draft'}
                </span>
              </TableCell>

              {/* Actions */}
              <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                <div className="flex justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                    onClick={() => onView?.(item)}
                    title="View details"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0 text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                    onClick={() => onEdit?.(item)}
                    title="Edit"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    onClick={() => onDelete?.(item.id)}
                    title="Delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}

          {tests.length === 0 && (
            <TableRow>
              <TableCell colSpan={7} className="h-40 text-center">
                <div className="flex flex-col items-center gap-2 text-slate-400">
                  <ClipboardList className="h-8 w-8 text-slate-300" />
                  <p className="text-sm font-medium">No tests found.</p>
                  <p className="text-xs">Try adjusting filters or create a new test.</p>
                </div>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
