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
  onEdit?: (passage: Passage) => void;
  onDelete?: (id: string) => void;
}

export function PassagesTable({ passages, loading, onEdit, onDelete }: PassagesTableProps) {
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
            <TableRow key={item.id} className="hover:bg-muted/50 transition-colors">
              <TableCell className="text-muted-foreground text-xs font-mono">{item.id.substring(0, 8)}...</TableCell>
              <TableCell>{item.typeId || (item as any).type?.id}</TableCell>
              <TableCell className="max-w-md truncate text-muted-foreground" title={item.content || item.transcript}>
                {item.content ? (
                  <span dangerouslySetInnerHTML={{ __html: item.content.substring(0, 80) + (item.content.length > 80 ? '...' : '') }} />
                ) : item.transcript ? (
                  <span className="italic">{item.transcript.substring(0, 80)}...</span>
                ) : '-'}
              </TableCell>
              <TableCell className="text-muted-foreground">{item.partId || (item as any).part?.id}</TableCell>
              <TableCell>
                <div className="flex gap-1">
                  {item.audioUrl && <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800" title="Has Audio">🎵</span>}
                  {item.imageUrl && <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-pink-100 text-pink-800" title="Has Image">🖼️</span>}
                </div>
              </TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-2">
                  <button onClick={() => onEdit?.(item)} className="text-indigo-600 hover:text-indigo-900 cursor-pointer text-sm">Edit</button>
                  <button onClick={() => onDelete?.(item.id)} className="text-red-600 hover:text-red-900 cursor-pointer text-sm">Delete</button>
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
