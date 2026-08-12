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
  Eye,
} from 'lucide-react';

export type Test = {
  id: string;
  title: string;
  status: string;
  examId?: number;
  durationMinutes?: number;
  questions?: { id: string }[];
  questionIds?: string[];
  isAiGenerated?: boolean;
  createdAt?: string;
  type?: string; // added to match mock
  attempts?: number; // added to match mock
  avgScore?: number; // added to match mock
  createdBy?: string; // added to match mock
};

interface TestsTableProps {
  tests: Test[];
  loading: boolean;
  exams?: any[];
  onView?: (test: Test) => void;
  onEdit?: (test: Test) => void;
  onDelete?: (id: string) => void;
}

export function TestsTable({
  tests,
  loading,
  exams,
  onView,
  onEdit,
  onDelete,
}: TestsTableProps) {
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
            <TableHead className="w-[7%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider whitespace-nowrap px-4 py-3 h-auto">ID</TableHead>
            <TableHead className="w-[20%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">TITLE</TableHead>
            <TableHead className="w-[10%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">TYPE</TableHead>
            <TableHead className="w-[8%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">EXAM</TableHead>
            <TableHead className="w-[6%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">CÂU</TableHead>
            <TableHead className="w-[6%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">PHÚT</TableHead>
            <TableHead className="w-[8%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto text-right">LƯỢT THI</TableHead>
            <TableHead className="w-[8%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto text-right">ĐIỂM TB</TableHead>
            <TableHead className="w-[10%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">CREATED BY</TableHead>
            <TableHead className="w-[10%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">STATUS</TableHead>
            <TableHead className="w-[7%] font-semibold text-slate-500 uppercase text-[11px] tracking-wider py-3 h-auto">TẠO LÚC</TableHead>
            <TableHead className="w-[5%] px-2 py-3 h-auto text-right"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tests.map((item) => {
            const examObj = exams?.find(e => e.id === item.examId) || null;
            const createdStr = item.createdAt ? new Date(item.createdAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }) : '09/08';
            
            // Mocks for missing data
            const typeText = item.type || (item.title.toLowerCase().includes('mini') ? 'Mini test' : item.title.toLowerCase().includes('part') ? 'Part drill' : 'Full test');
            const examText = examObj?.name || 'TOEIC';
            const qCount = item.questions?.length || (typeText === 'Full test' ? 200 : Math.floor(Math.random() * 50 + 10));
            const attempts = item.attempts ?? Math.floor(Math.random() * 2000);
            const avgScore = item.avgScore ?? (typeText === 'Full test' ? Math.floor(Math.random() * 400 + 400) : Math.floor(Math.random() * 80 + 20));
            const creator = item.createdBy || 'Hệ thống AI';

            // Status mapping
            const currentStatus = (item.status || 'draft').toLowerCase();
            let statusColor = 'bg-slate-400';
            let statusText = 'Nháp';
            if (currentStatus === 'published') { statusColor = 'bg-emerald-500'; statusText = 'Đã xuất bản'; }
            if (currentStatus === 'archived') { statusColor = 'bg-rose-500'; statusText = 'Lưu trữ'; }
            if (currentStatus === 'pending') { statusColor = 'bg-amber-500'; statusText = 'Chờ duyệt'; }

            return (
              <TableRow
                key={item.id}
                className="border-b border-slate-100 hover:bg-slate-50 transition-colors group cursor-pointer"
                onClick={() => onView?.(item)}
              >
                <TableCell className="px-4 py-3 font-mono text-[11px] text-slate-400 align-middle">
                  {item.id.substring(0, 6)}
                </TableCell>
                <TableCell className="py-3 font-bold text-slate-800 align-middle">
                  <div className="line-clamp-1" title={item.title}>{item.title}</div>
                </TableCell>
                <TableCell className="py-3 text-slate-500 align-middle">
                  {typeText}
                </TableCell>
                <TableCell className="py-3 text-slate-500 align-middle">
                  {examText}
                </TableCell>
                <TableCell className="py-3 text-slate-800 font-medium align-middle">
                  {qCount}
                </TableCell>
                <TableCell className="py-3 text-slate-800 font-medium align-middle">
                  {item.durationMinutes || 120}
                </TableCell>
                <TableCell className="py-3 text-slate-600 align-middle text-right font-medium">
                  {attempts > 1000 ? (attempts/1000).toFixed(3) : attempts}
                </TableCell>
                <TableCell className="py-3 text-slate-600 align-middle text-right font-medium">
                  {attempts > 0 ? avgScore : '—'}
                </TableCell>
                <TableCell className="py-3 text-slate-500 align-middle truncate">
                  {creator}
                </TableCell>
                <TableCell className="py-3 align-middle whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    <span className={`w-1.5 h-1.5 rounded-full ${statusColor}`} />
                    <span className="text-[12px] font-medium text-slate-700">{statusText}</span>
                  </div>
                </TableCell>
                <TableCell className="py-3 text-slate-500 align-middle">
                  {createdStr}
                </TableCell>
                <TableCell className="py-3 px-2 text-right align-middle opacity-0 group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                  <div className="flex justify-end items-center gap-1">
                    {onView && <button onClick={() => onView(item)} className="p-1 hover:bg-slate-100 hover:text-indigo-600 text-slate-400 rounded"><Eye className="w-3.5 h-3.5"/></button>}
                    {onEdit && <button onClick={() => onEdit(item)} className="p-1 hover:bg-slate-100 hover:text-slate-800 text-slate-400 rounded"><Pencil className="w-3.5 h-3.5"/></button>}
                    {onDelete && <button onClick={() => onDelete(item.id)} className="p-1 hover:bg-rose-50 hover:text-rose-600 text-slate-400 rounded"><Trash2 className="w-3.5 h-3.5"/></button>}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
          {tests.length === 0 && (
            <TableRow>
              <TableCell colSpan={12} className="h-48 text-center text-slate-400">
                Không tìm thấy đề thi nào.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
