'use client';

import * as React from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { Vocabulary, playAudio } from './vocabulary-table';
import { Volume2, Sparkles, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

interface VocabularySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: Vocabulary | null;
}

export function VocabularySheet({ open, onOpenChange, item }: VocabularySheetProps) {
  if (!item) return null;

  const currentStatus = (item.reviewStatus || 'pending').toLowerCase();
  
  let StatusIcon = Clock;
  let statusColor = 'text-amber-600 bg-amber-50 border-amber-200';
  let statusText = 'Chờ duyệt';
  
  if (currentStatus === 'approved') {
    StatusIcon = CheckCircle2;
    statusColor = 'text-emerald-600 bg-emerald-50 border-emerald-200';
    statusText = 'Đã duyệt';
  } else if (currentStatus === 'rejected') {
    StatusIcon = XCircle;
    statusColor = 'text-rose-600 bg-rose-50 border-rose-200';
    statusText = 'Từ chối';
  }

  const diffMap: Record<string, { label: string; color: string }> = {
    A1: { label: 'A1 (Beginner)', color: 'bg-emerald-100 text-emerald-700' },
    A2: { label: 'A2 (Elementary)', color: 'bg-green-100 text-green-700' },
    B1: { label: 'B1 (Intermediate)', color: 'bg-blue-100 text-blue-700' },
    B2: { label: 'B2 (Upper Intermediate)', color: 'bg-indigo-100 text-indigo-700' },
    C1: { label: 'C1 (Advanced)', color: 'bg-purple-100 text-purple-700' },
    C2: { label: 'C2 (Proficient)', color: 'bg-rose-100 text-rose-700' },
    easy: { label: 'Dễ', color: 'bg-green-100 text-green-700' },
    medium: { label: 'Trung bình', color: 'bg-blue-100 text-blue-700' },
    hard: { label: 'Khó', color: 'bg-orange-100 text-orange-700' },
  };

  const posMap: Record<string, string> = {
    noun: "Danh từ",
    verb: "Động từ",
    adj: "Tính từ",
    adv: "Trạng từ",
    prep: "Giới từ",
    conj: "Liên từ",
    pron: "Đại từ",
  };

  const posKey = item.partOfSpeech || item.pos || 'noun';
  const posLabel = posMap[posKey] || posKey;

  const difficulty = diffMap[item.difficulty || 'medium'] || diffMap['medium'];
  const topicName = ((item.topic as any)?.name) || (typeof item.topic === 'string' ? item.topic : 'General');

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-md overflow-y-auto bg-slate-50 p-0 border-l border-slate-200">
        <SheetHeader className="px-6 py-5 bg-white border-b border-slate-200 sticky top-0 z-10">
          <div className="flex items-start justify-between">
            <div>
              <SheetTitle className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                {item.word}
                {item.audioUrl && (
                  <button
                    type="button"
                    className="w-8 h-8 ml-1 flex items-center justify-center rounded-full bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors"
                    onClick={(e) => { e.stopPropagation(); playAudio(item.audioUrl!); }}
                    title="Phát audio"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                )}
                {item.isAiGenerated && (
                  <span title="Tạo bởi AI">
                    <Sparkles className="w-4 h-4 text-indigo-500" />
                  </span>
                )}
              </SheetTitle>
              <SheetDescription className="text-slate-500 font-mono mt-1">
                {item.pronunciation || '/-/'}
              </SheetDescription>
            </div>
            
            <Badge variant="outline" className={`flex items-center gap-1 font-medium ${statusColor}`}>
              <StatusIcon className="w-3.5 h-3.5" />
              {statusText}
            </Badge>
          </div>
        </SheetHeader>

        <div className="p-6 space-y-6">
          {/* Quick Info Grid */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Từ loại</span>
              <span className="text-sm font-medium text-slate-700 capitalize">{posLabel}</span>
            </div>
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Độ khó</span>
              <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${difficulty.color}`}>
                {difficulty.label}
              </span>
            </div>
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Chủ đề</span>
              <span className="text-sm font-medium text-indigo-600 line-clamp-1" title={topicName}>{topicName}</span>
            </div>
          </div>

          {/* Meaning Block */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Ý nghĩa</h4>
            <div className="space-y-3">
              <div>
                <span className="text-sm text-slate-500 block mb-1">Tiếng Việt</span>
                <p className="text-slate-800 font-medium">{item.meaningVi || '-'}</p>
              </div>
              {item.meaningEn && (
                <div className="pt-2 border-t border-slate-100 mt-2">
                  <span className="text-sm text-slate-500 block mb-1">Tiếng Anh</span>
                  <p className="text-slate-800 font-medium">{item.meaningEn}</p>
                </div>
              )}
            </div>
          </div>

          {/* Example Block */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Ví dụ</h4>
            <p className="text-slate-700 italic">
              {item.exampleSentence || item.example || '-'}
            </p>
          </div>
          {/* Metadata Block */}
          <div className="bg-slate-100/50 p-4 rounded-xl border border-slate-200">
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Thông tin hệ thống</h4>
            <div className="space-y-2 text-sm text-slate-600">
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Mã ID</span>
                <span className="font-mono text-xs text-slate-400 bg-slate-200/50 px-1.5 py-0.5 rounded">{item.id.split('-').pop() || item.id}</span>
              </div>
              {item.language && (
                <div className="flex justify-between items-center mt-1.5">
                  <span className="text-slate-500">Ngôn ngữ gốc</span>
                  <span className="font-medium text-slate-700">{item.language.toUpperCase()}</span>
                </div>
              )}
              {(item as any).createdAt && (
                <div className="flex justify-between items-center mt-1.5">
                  <span className="text-slate-500">Ngày tạo</span>
                  <span className="text-slate-700">{new Date((item as any).createdAt).toLocaleDateString('vi-VN')}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
