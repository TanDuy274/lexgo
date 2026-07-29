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

export type Vocabulary = {
  id: string;
  word: string;
  meaning: string;
  pos?: string;
  pronunciation?: string;
};

export function VocabularyTable({ vocabulary, loading }: { vocabulary: Vocabulary[]; loading: boolean }) {
  if (loading) {
    return <div className="p-8 text-center text-muted-foreground animate-pulse">Loading vocabulary data...</div>;
  }

  return (
    <div className="rounded-md border bg-white shadow-sm overflow-hidden">
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow>
            <TableHead>ID</TableHead>
            <TableHead>Word</TableHead>
            <TableHead>Meaning</TableHead>
            <TableHead>Part of Speech (POS)</TableHead>
            <TableHead>Pronunciation</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {vocabulary.map((item) => (
            <TableRow key={item.id} className="hover:bg-muted/50 transition-colors">
              <TableCell className="text-muted-foreground text-xs font-mono">{item.id.substring(0, 8)}...</TableCell>
              <TableCell className="font-bold text-indigo-700">{item.word}</TableCell>
              <TableCell className="text-muted-foreground">{item.meaning}</TableCell>
              <TableCell>
                {item.pos ? (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-800 border border-gray-200">
                    {item.pos}
                  </span>
                ) : '-'}
              </TableCell>
              <TableCell className="text-muted-foreground italic">{item.pronunciation || '-'}</TableCell>
            </TableRow>
          ))}
          {vocabulary.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                No vocabulary found.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
