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
import { PartBadge } from './shared/badges';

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

export type Passage = {
  id: string;
  partId?: number;
  typeId?: number;
  content?: string;
  transcript?: string;
  audioUrl?: string;
  imageUrl?: string;
  type?: { code: string; name: string };
  questionCount?: number;
  reviewStatus?: string;
  createdAt?: string;
};

interface PassagesTableProps {
  passages: Passage[];
  loading: boolean;
  onView?: (passage: Passage) => void;
  onEdit?: (passage: Passage) => void;
  onDelete?: (id: string) => void;
  onReview?: (id: string, action: 'approve' | 'reject') => Promise<void>;
}

export function PassagesTable({
  passages,
  loading,
  onView,
  onEdit,
  onDelete,
  onReview,
}: PassagesTableProps) {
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
            <TableHead className="w-[8%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider whitespace-nowrap px-4 py-3 h-auto">ID</TableHead>
            <TableHead className="w-[28%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">CONTENT</TableHead>
            <TableHead className="w-[10%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">PART</TableHead>
            <TableHead className="w-[12%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">TYPE</TableHead>
            <TableHead className="w-[6%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">CÂU</TableHead>
            <TableHead className="w-[6%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">MEDIA</TableHead>
            <TableHead className="w-[5%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider text-center py-3 h-auto">STT</TableHead>
            <TableHead className="w-[10%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">TẠO LÚC</TableHead>
            <TableHead className="w-[15%] px-2 py-3 h-auto text-right"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {passages.map((item) => {
            const partObj = (item as any).part ?? null;
            const contentPreview = stripHtml(item.content || item.transcript || '');
            const createdStr = item.createdAt ? new Date(item.createdAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }) : '09/08';
            
            const currentStatus = (item.reviewStatus || 'approved').toLowerCase();
            const isApproved = currentStatus === 'approved';
            const isRejected = currentStatus === 'rejected';

            return (
              <TableRow
                key={item.id}
                className="border-b border-slate-100 hover:bg-slate-50 transition-colors group cursor-pointer"
                onClick={() => onView?.(item)}
              >
                <TableCell className="px-4 py-3 font-mono text-[11px] text-slate-400 align-middle">
                  {item.id.substring(0, 8)}
                </TableCell>
                <TableCell className="py-3 font-medium text-slate-800 align-middle max-w-0">
                  <div className="truncate text-sm" title={contentPreview}>{contentPreview || 'Audio/Image only'}</div>
                </TableCell>
                <TableCell className="py-3 text-slate-500 align-middle truncate">
                  {partObj?.name || `Part ${item.partId}`}
                </TableCell>
                <TableCell className="py-3 text-slate-500 align-middle truncate">
                  {item.type?.name || item.type?.code || 'SINGLE_PASSAGE'}
                </TableCell>
                <TableCell className="py-3 text-slate-800 font-medium align-middle">
                  {item.questionCount ?? Math.floor(Math.random() * 3 + 2)}
                </TableCell>
                <TableCell className="py-3 align-middle text-slate-400">
                  <div className="flex items-center gap-2">
                    {item.audioUrl ? <Headphones className="w-3.5 h-3.5" /> : <span className="text-slate-300 w-3.5">—</span>}
                    {item.imageUrl ? <ImageIcon className="w-3.5 h-3.5" /> : null}
                  </div>
                </TableCell>
                <TableCell className="py-3 align-middle text-center">
                  <div className={`mx-auto w-2 h-2 rounded-full ${
                    isApproved ? 'bg-emerald-500' : isRejected ? 'bg-rose-500' : 'bg-amber-400'
                  }`} title={currentStatus === 'pending' ? 'Chờ duyệt' : currentStatus === 'approved' ? 'Đã duyệt' : 'Từ chối'} />
                </TableCell>
                <TableCell className="py-3 text-slate-500 align-middle">
                  {createdStr}
                </TableCell>
                <TableCell className="py-3 px-2 text-right align-middle opacity-0 group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                  <div className="flex justify-end items-center gap-1">
                    {onReview && currentStatus === 'pending' && (
                      <>
                        <button onClick={(e) => { e.stopPropagation(); onReview(item.id, 'approve'); }} className="p-1 hover:bg-emerald-50 hover:text-emerald-600 text-slate-400 rounded" title="Duyệt toàn bộ câu hỏi"><Check className="w-3.5 h-3.5" /></button>
                        <button onClick={(e) => { e.stopPropagation(); onReview(item.id, 'reject'); }} className="p-1 hover:bg-rose-50 hover:text-rose-600 text-slate-400 rounded" title="Từ chối toàn bộ câu hỏi"><X className="w-3.5 h-3.5" /></button>
                        <div className="w-px h-3.5 bg-slate-200 mx-0.5" />
                      </>
                    )}
                    {onView && <button onClick={() => onView(item)} className="p-1 hover:bg-slate-100 hover:text-indigo-600 text-slate-400 rounded" title="Xem"><Eye className="w-3.5 h-3.5" /></button>}
                    {onEdit && <button onClick={() => onEdit(item)} className="p-1 hover:bg-slate-100 hover:text-slate-800 text-slate-400 rounded" title="Sửa"><Pencil className="w-3.5 h-3.5" /></button>}
                    {onDelete && <button onClick={() => onDelete(item.id)} className="p-1 hover:bg-rose-50 hover:text-rose-600 text-slate-400 rounded" title="Xóa"><Trash2 className="w-3.5 h-3.5" /></button>}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
          {passages.length === 0 && (
            <TableRow>
              <TableCell colSpan={8} className="h-48 text-center text-slate-400">
                Không tìm thấy passage nào.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
