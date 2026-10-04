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
import {
  Pencil,
  Trash2,
  Volume2,
  Check,
  X,
} from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';

let currentAudio: HTMLAudioElement | null = null;
export const playAudio = (url: string) => {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
  }
  currentAudio = new Audio(url);
  currentAudio.play();
};

/** Loại từ trong kho (khớp dữ liệu AI sinh: có cả cụm từ / cụm động từ) */
export const POS_OPTIONS: { value: string; label: string }[] = [
  { value: 'noun', label: 'Danh từ' },
  { value: 'verb', label: 'Động từ' },
  { value: 'adj', label: 'Tính từ' },
  { value: 'adv', label: 'Trạng từ' },
  { value: 'prep', label: 'Giới từ' },
  { value: 'conj', label: 'Liên từ' },
  { value: 'pron', label: 'Đại từ' },
  { value: 'phrase', label: 'Cụm từ' },
  { value: 'phrasal verb', label: 'Cụm động từ' },
];

export const CEFR_OPTIONS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export type Vocabulary = {
  id: string;
  word: string;
  language?: string;
  pronunciation?: string;
  pos?: string;
  partOfSpeech?: string;
  meaningVi?: string;
  meaningEn?: string;
  example?: string;
  exampleSentence?: string;
  topic?: string;
  difficulty?: string;
  audioUrl?: string;
  reviewStatus?: string;
  isAiGenerated?: boolean;
  createdAt?: string;
};

interface VocabularyTableProps {
  vocabulary: Vocabulary[];
  loading: boolean;
  onEdit?: (item: Vocabulary) => void;
  onDelete?: (id: string) => void;
  selectedIds?: string[];
  onSelect?: (id: string, checked: boolean) => void;
  onSelectAll?: (checked: boolean) => void;
  onView?: (item: Vocabulary) => void;
  onReview?: (id: string, action: 'approved' | 'rejected') => Promise<void>;
}

export function VocabularyTable({
  vocabulary,
  loading,
  onEdit,
  onDelete,
  selectedIds = [],
  onSelect,
  onSelectAll,
  onView,
  onReview,
}: VocabularyTableProps) {
  const allSelected = vocabulary.length > 0 && selectedIds.length === vocabulary.length;
  const someSelected = selectedIds.length > 0 && selectedIds.length < vocabulary.length;

  if (loading) {
    return (
      <div className="bg-white border-y border-slate-200">
        <div className="animate-pulse h-64 bg-slate-50 flex items-center justify-center text-slate-400">Loading...</div>
      </div>
    );
  }

  return (
    <div className="bg-white border-y sm:border sm:rounded-lg border-slate-200 overflow-x-auto ">
      <Table className="w-full text-sm">
        <TableHeader className="bg-white border-b border-slate-200">
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-[3%] px-4 py-3 h-auto">
              <Checkbox 
                checked={allSelected} 
                onCheckedChange={(checked) => onSelectAll?.(!!checked)}
                className="border-slate-300"
              />
            </TableHead>
            <TableHead className="w-[7%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider whitespace-nowrap px-4 py-3 h-auto">ID</TableHead>
            <TableHead className="w-[12%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">WORD</TableHead>
            <TableHead className="w-[12%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">PRONUNCIATION</TableHead>
            <TableHead className="w-[8%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">POS</TableHead>
            <TableHead className="w-[15%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">MEANING VI</TableHead>
            <TableHead className="w-[20%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">EXAMPLE</TableHead>
            <TableHead className="w-[8%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">TOPIC</TableHead>
            <TableHead className="w-[7%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">ĐỘ KHÓ</TableHead>
            <TableHead className="w-[6%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">AUDIO</TableHead>
            <TableHead className="w-[10%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">REVIEW</TableHead>
            <TableHead className="w-[1%] px-2 py-3 h-auto text-right"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {vocabulary.map((item) => {
            const currentStatus = (item.reviewStatus || 'pending').toLowerCase();
            let statusColor = 'bg-amber-500';
            let statusText = 'Chờ duyệt';
            if (currentStatus === 'approved') { statusColor = 'bg-emerald-500'; statusText = 'Đã duyệt'; }
            if (currentStatus === 'rejected') { statusColor = 'bg-rose-500'; statusText = 'Từ chối'; }

            // Độ khó từ vựng lưu theo CEFR (A1–C2)
            const diffText = item.difficulty || '—';

            const isSelected = selectedIds.includes(item.id);

            return (
              <TableRow
                key={item.id}
                className={`border-b border-slate-100 hover:bg-slate-50 transition-colors group cursor-pointer ${isSelected ? 'bg-indigo-50/30' : ''}`}
                onClick={() => onView?.(item)}
              >
                <TableCell className="px-4 py-3 align-middle" onClick={(e) => e.stopPropagation()}>
                  <Checkbox 
                    checked={isSelected}
                    onCheckedChange={(checked) => onSelect?.(item.id, !!checked)}
                    className="border-slate-300"
                  />
                </TableCell>
                <TableCell className="px-4 py-3 font-mono text-[11px] text-slate-400 align-middle">
                  {item.id.substring(0, 6)}
                </TableCell>
                <TableCell className="py-3 font-medium text-slate-800 align-middle">
                  <div className="flex items-center gap-1.5">
                    {item.word}
                    {item.isAiGenerated && (
                      <span title="Tạo bởi AI" className="text-indigo-500 bg-indigo-50 p-0.5 rounded">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8" y2="16"/><line x1="16" y1="16" x2="16" y2="16"/></svg>
                      </span>
                    )}
                  </div>
                </TableCell>
                <TableCell className="py-3 text-slate-500 align-middle truncate font-mono text-xs">
                  {item.pronunciation || '—'}
                </TableCell>
                <TableCell className="py-3 text-slate-500 align-middle">
                  {item.partOfSpeech || item.pos || '—'}
                </TableCell>
                <TableCell className="py-3 text-slate-700 align-middle truncate">
                  {item.meaningVi}
                </TableCell>
                <TableCell className="py-3 text-slate-500 align-middle truncate max-w-[200px]" title={item.exampleSentence || item.example}>
                  {item.exampleSentence || item.example}
                </TableCell>
                <TableCell className="py-3 text-slate-600 align-middle truncate">
                  {((item.topic as any)?.name) || (typeof item.topic === 'string' ? item.topic : '—')}
                </TableCell>
                <TableCell className="py-3 text-slate-600 align-middle">
                  {diffText}
                </TableCell>
                <TableCell className="py-3 align-middle text-slate-400">
                  {item.audioUrl ? (
                    <span title="Phát audio">
                      <Volume2 
                        className="w-4 h-4 cursor-pointer hover:text-indigo-500 transition-colors" 
                        onClick={(e) => {
                          e.stopPropagation();
                          playAudio(item.audioUrl!);
                        }}
                      />
                    </span>
                  ) : (
                    <span title="Không có audio">
                      <Volume2 className="w-4 h-4 opacity-30 cursor-not-allowed" />
                    </span>
                  )}
                </TableCell>

                <TableCell className="py-3 align-middle whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    <span className={`w-1.5 h-1.5 rounded-full ${statusColor}`} />
                    <span className="text-[12px] font-medium text-slate-700">{statusText}</span>
                  </div>
                </TableCell>
                <TableCell className="py-3 px-2 text-right align-middle opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-end items-center gap-1">
                    {currentStatus === 'pending' && onReview && (
                      <>
                        <button onClick={(e) => { e.stopPropagation(); onReview(item.id, 'approved'); }} className="p-1 hover:bg-emerald-50 hover:text-emerald-600 text-slate-400 rounded"><Check className="w-3.5 h-3.5"/></button>
                        <button onClick={(e) => { e.stopPropagation(); onReview(item.id, 'rejected'); }} className="p-1 hover:bg-rose-50 hover:text-rose-600 text-slate-400 rounded"><X className="w-3.5 h-3.5"/></button>
                        <div className="w-px h-4 bg-slate-200 mx-1" />
                      </>
                    )}
                    {onEdit && <button onClick={(e) => { e.stopPropagation(); onEdit(item); }} className="p-1 hover:bg-slate-100 hover:text-slate-800 text-slate-400 rounded"><Pencil className="w-3.5 h-3.5"/></button>}
                    {onDelete && <button onClick={(e) => { e.stopPropagation(); onDelete(item.id); }} className="p-1 hover:bg-rose-50 hover:text-rose-600 text-slate-400 rounded"><Trash2 className="w-3.5 h-3.5"/></button>}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
          {vocabulary.length === 0 && (
            <TableRow>
              <TableCell colSpan={12} className="h-48 text-center text-slate-400">
                Không tìm thấy từ vựng nào.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
