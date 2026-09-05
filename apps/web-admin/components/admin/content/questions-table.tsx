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
  Image as ImageIcon,
  Headphones,
  Eye,
  Check,
  X,
} from 'lucide-react';

export function stripHtml(html: string) {
  if (!html) return '';
  let text = html.replace(/!\[[^\]]*\]\([^)]+\)/g, '');
  if (typeof document !== 'undefined') {
    const tmp = document.createElement('div');
    tmp.innerHTML = text;
    text = tmp.textContent || tmp.innerText || '';
  }
  return text.replace(/<[^>]+>/g, '').trim();
}

export type Question = {
  id: string;
  type: string;
  content?: string;
  status: string;
  partId?: number;
  difficulty?: string;
  explanation?: string;
  audioUrl?: string;
  imageUrl?: string;
  choices?: { label: string; content: string; isCorrect: boolean }[];
  version?: string;
};

interface QuestionsTableProps {
  questions: Question[];
  loading: boolean;
  onView?: (question: Question) => void;
  onEdit?: (question: Question) => void;
  onDelete?: (id: string) => void;
  onReview?: (id: string, action: 'approve' | 'reject', comment?: string) => Promise<void>;
}

export function QuestionsTable({
  questions,
  loading,
  onView,
  onEdit,
  onDelete,
  onReview,
}: QuestionsTableProps) {
  if (loading) {
    return (
      <div className="bg-white border-y border-slate-200">
        <div className="animate-pulse h-64 bg-slate-50 flex items-center justify-center text-slate-400">Đang tải...</div>
      </div>
    );
  }

  return (
    <div className="bg-white border-y sm:border sm:rounded-lg border-slate-200 overflow-x-auto">
      <Table className="w-full text-sm">
        <TableHeader className="bg-white">
          <TableRow className="hover:bg-transparent border-b-slate-100">
            <TableHead className="w-[8%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider whitespace-nowrap px-4 py-3 h-auto">ID</TableHead>
            <TableHead className="w-[32%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">CONTENT</TableHead>
            <TableHead className="w-[12%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">PART</TableHead>
            <TableHead className="w-[10%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">TYPE</TableHead>
            <TableHead className="w-[8%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto text-center">ĐỘ KHÓ</TableHead>
            <TableHead className="w-[8%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto text-center">MEDIA</TableHead>
            <TableHead className="w-[5%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto text-center">REVIEW</TableHead>
            <TableHead className="w-[17%] px-2 py-3 h-auto"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {questions.map((item) => {
            const partObj = (item as any).part ?? null;
            const currentStatus = (item.status || (item as any).reviewStatus || 'pending').toLowerCase();
            const isApproved = currentStatus === 'approved';
            const isRejected = currentStatus === 'rejected';

            // Clean content text
            const previewText = stripHtml(item.content || '') || 'Audio / Image';

            // Get Correct Answer
            // Get Correct Answer
            const correctChoice = item.choices?.find(c => c.isCorrect);
            const correctAnswer = correctChoice ? correctChoice.label : '-';

            return (
              <TableRow key={item.id} className="hover:bg-slate-50 group border-b-slate-100/60 cursor-pointer" onClick={() => onView?.(item)}>
                <TableCell className="px-4 py-3 align-top font-mono text-[13px] text-slate-400">
                  {item.id.split('-').pop()?.substring(0, 7) || item.id}
                </TableCell>
                <TableCell className="py-3 align-top text-[13px] text-slate-700 font-medium max-w-[200px] md:max-w-[300px] lg:max-w-[400px] xl:max-w-[500px] truncate whitespace-normal">
                  <div className="line-clamp-2 leading-relaxed" title={previewText}>{previewText}</div>
                  {(item as any).translation && (
                    <div className="line-clamp-1 mt-1 text-[12px] italic text-emerald-600 font-normal">
                      {(item as any).translation.replace(/<[^>]+>/g, '')}
                    </div>
                  )}
                </TableCell>
                <TableCell className="py-3 align-top text-[13px] text-slate-500">
                  {partObj ? partObj.name : (item.partId ? `Part ${item.partId}` : '-')}
                </TableCell>
                <TableCell className="py-3 align-top text-[13px] text-slate-500">
                  {(item as any).passageId ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-100">
                      Thuộc Passage
                    </span>
                  ) : (
                    (item as any).questionType?.name || item.type || 'Câu hỏi đơn'
                  )}
                </TableCell>
                <TableCell className="py-3 align-top text-center text-[13px] text-slate-500">
                  {item.difficulty === 'easy' ? 'Dễ' : item.difficulty === 'hard' ? 'Khó' : 'Vừa'}
                </TableCell>
                <TableCell className="py-3 align-middle text-slate-400">
                  <div className="flex items-center justify-center gap-1.5">
                    {item.audioUrl ? <span title="Có Audio"><Headphones className="w-3.5 h-3.5" /></span> : <span className="text-slate-300">-</span>}
                    {item.imageUrl ? <span title="Có Hình ảnh"><ImageIcon className="w-3.5 h-3.5" /></span> : <span className="text-slate-300">-</span>}
                  </div>
                </TableCell>
                <TableCell className="py-3 align-top text-center">
                  <div className={`mx-auto w-2 h-2 rounded-full ${
                    isApproved ? 'bg-emerald-500' : isRejected ? 'bg-rose-500' : 'bg-amber-400'
                  }`} title={currentStatus} />
                </TableCell>
                <TableCell className="py-3 align-top whitespace-nowrap text-right">
                  <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    {currentStatus === 'pending' && onReview && (
                      <>
                        <button
                          onClick={(e) => { e.stopPropagation(); onReview(item.id, 'approve'); }}
                          className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors"
                          title="Duyệt"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); onReview(item.id, 'reject'); }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                          title="Từ chối"
                        >
                          <X className="w-4 h-4" />
                        </button>
                        <div className="w-px h-4 bg-slate-200 mx-1" />
                      </>
                    )}
                    <button
                      onClick={(e) => { e.stopPropagation(); onEdit?.(item); }}
                      className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors"
                      title="Sửa"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); onDelete?.(item.id); }}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                      title="Xoá"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
          {questions.length === 0 && !loading && (
            <TableRow>
              <TableCell colSpan={8} className="h-32 text-center text-slate-400">
                Không tìm thấy câu hỏi nào
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
