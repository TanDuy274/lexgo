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

export type Passage = {
  id: string;
  partId: number;
  typeId: number;
  content?: string;
  audioUrl?: string;
  transcript?: string;
  imageUrl?: string;
};

interface PassagesTableProps {
  passages: Passage[];
  loading: boolean;
  onView?: (passage: Passage) => void;
  onEdit?: (passage: Passage) => void;
  onDelete?: (id: string) => void;
}

export function PassagesTable({ passages, loading, onView, onEdit, onDelete }: PassagesTableProps) {
  if (loading) {
    return <div className="p-8 text-center text-muted-foreground animate-pulse">Loading passages data...</div>;
  }

  return (
    <div className="rounded-md border bg-white shadow-sm overflow-hidden">
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow>
            <TableHead>ID</TableHead>
            <TableHead>Type ID</TableHead>
            <TableHead>Content / Transcript</TableHead>
            <TableHead>Part ID</TableHead>
            <TableHead>Media</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {passages.map((item) => (
            <TableRow 
              key={item.id} 
              className={`hover:bg-muted/50 transition-colors ${onView ? 'cursor-pointer' : ''}`}
              onClick={() => onView?.(item)}
            >
              <TableCell className="text-muted-foreground text-xs font-mono">{item.id.substring(0, 8)}...</TableCell>
              <TableCell className="font-semibold text-slate-700">
                {(item as any).type?.name || `Type ${item.typeId || (item as any).type?.id}`}
              </TableCell>
              <TableCell className="max-w-md truncate text-slate-600 font-medium" title={item.content || item.transcript}>
                {item.content ? (
                  <span dangerouslySetInnerHTML={{ __html: item.content.replace(/<[^>]+>/g, '').substring(0, 70) + (item.content.replace(/<[^>]+>/g, '').length > 70 ? '...' : '') }} />
                ) : item.transcript ? (
                  <span className="italic text-slate-500">{item.transcript.substring(0, 70)}...</span>
                ) : '-'}
              </TableCell>
              <TableCell>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                  Part {item.partId || (item as any).part?.id}
                </span>
              </TableCell>
              <TableCell>
                <div className="flex gap-1.5">
                  {item.audioUrl && (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-100" title="Has Audio">
                      Audio
                    </span>
                  )}
                  {item.imageUrl && (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-100" title="Has Image">
                      Image
                    </span>
                  )}
                  {!item.audioUrl && !item.imageUrl && <span className="text-slate-400 text-xs">-</span>}
                </div>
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
          {passages.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                No passages found.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
