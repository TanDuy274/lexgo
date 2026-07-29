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
  onEdit?: (test: Test) => void;
  onDelete?: (id: string) => void;
}

export function TestsTable({ tests, loading, onEdit, onDelete }: TestsTableProps) {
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
            <TableRow key={item.id} className="hover:bg-muted/50 transition-colors">
              <TableCell className="text-muted-foreground text-xs font-mono">{item.id.substring(0, 8)}...</TableCell>
              <TableCell className="font-medium text-primary">{item.title}</TableCell>
              <TableCell className="uppercase text-xs">{item.type}</TableCell>
              <TableCell>{item.durationMinutes ? `${item.durationMinutes}m` : '-'}</TableCell>
              <TableCell>{item.totalQuestions || 0}</TableCell>
              <TableCell>
                {item.isAiGenerated ? (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-purple-100 text-purple-800">Yes</span>
                ) : (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-800">No</span>
                )}
              </TableCell>
              <TableCell>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                  item.status === 'published' ? 'bg-green-100 text-green-800' :
                  item.status === 'archived' ? 'bg-red-100 text-red-800' :
                  'bg-yellow-100 text-yellow-800'
                }`}>
                  {item.status || 'draft'}
                </span>
              </TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-2">
                  <button onClick={() => onEdit?.(item)} className="text-indigo-600 hover:text-indigo-900 cursor-pointer text-sm">Edit</button>
                  <button onClick={() => onDelete?.(item.id)} className="text-red-600 hover:text-red-900 cursor-pointer text-sm">Delete</button>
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
