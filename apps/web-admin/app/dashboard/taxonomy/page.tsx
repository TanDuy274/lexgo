'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type Exam = {
  id: number;
  code: string;
  name: string;
  language: string;
  scoringScale: string;
};

type Part = {
  id: number;
  name: string;
  description?: string;
  exam?: Exam;
  skill?: string;
  order?: number;
  passageCount?: number;
  questionCount?: number;
};

export default function TaxonomyPage() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [parts, setParts] = useState<Part[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [examsData, partsData] = await Promise.all([
        fetchApi('/content-svc/taxonomy/exams'),
        fetchApi('/content-svc/taxonomy/parts'),
      ]);
      setExams(examsData);
      setParts(partsData);
      
      // Auto-select first exam if available
      if (examsData?.length > 0) {
        setSelectedExamId(examsData[0].id);
      }
    } catch (error: any) {
      console.error('Failed to load taxonomy data', error);
      if (error?.message !== 'Session expired') {
        alert('Failed to load data. See console for details.');
      }
    } finally {
      setLoading(false);
    }
  };

  const filteredParts = parts.filter(p => p.exam?.id === selectedExamId);
  const selectedExam = exams.find(e => e.id === selectedExamId);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Taxonomy</h2>
          <p className="mt-1 text-sm text-slate-500">
            Chương trình → kỹ năng → part. Đây là gốc của mọi nội dung luyện thi.
          </p>
        </div>
        <Button className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm h-9 px-4 text-sm rounded-lg">
          <Plus className="mr-1.5 h-4 w-4" /> Thêm part
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)] items-start">
        {/* Sidebar: Chương trình */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 font-semibold text-sm border-b border-slate-100 text-slate-900 bg-slate-50/50">
            Chương trình
          </div>
          {loading ? (
            <div className="p-4 text-sm text-slate-400 animate-pulse">Đang tải...</div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {exams.map((p) => {
                const isActive = p.id === selectedExamId;
                return (
                  <li
                    key={p.id}
                    onClick={() => setSelectedExamId(p.id)}
                    className={`flex items-center justify-between px-4 py-3 text-[13px] cursor-pointer transition-colors ${
                      isActive ? 'bg-indigo-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span className={isActive ? 'font-semibold text-indigo-700' : 'font-medium text-slate-600'}>
                      {p.name}
                    </span>
                    {/* Fake coming soon for testing layout */}
                    {p.code === 'hsk' && (
                      <span className="text-[10px] uppercase font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">sắp có</span>
                    )}
                  </li>
                );
              })}
              {exams.length === 0 && (
                <li className="px-4 py-3 text-[13px] text-slate-400">Không có dữ liệu</li>
              )}
            </ul>
          )}
        </div>

        {/* Main Content: Parts Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 font-semibold text-sm border-b border-slate-100 text-slate-900 bg-slate-50/50">
            {selectedExam ? `${selectedExam.name} · ${filteredParts.length} parts` : 'Parts'}
          </div>
          <div className="overflow-x-auto">
            <Table className="w-full text-sm">
              <TableHeader className="bg-white border-b border-slate-200">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-16 font-semibold text-slate-500 text-[11px] uppercase tracking-wider px-4 py-3 h-auto">#</TableHead>
                  <TableHead className="font-semibold text-slate-500 text-[11px] uppercase tracking-wider py-3 h-auto">Part</TableHead>
                  <TableHead className="w-32 font-semibold text-slate-500 text-[11px] uppercase tracking-wider py-3 h-auto">Kỹ năng</TableHead>
                  <TableHead className="w-28 font-semibold text-slate-500 text-[11px] uppercase tracking-wider py-3 h-auto text-right">Passages</TableHead>
                  <TableHead className="w-28 font-semibold text-slate-500 text-[11px] uppercase tracking-wider py-3 h-auto text-right">Questions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-48 text-center text-slate-400 animate-pulse">Đang tải...</TableCell>
                  </TableRow>
                ) : filteredParts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-48 text-center text-slate-400">Chưa có part nào cho chương trình này.</TableCell>
                  </TableRow>
                ) : (
                  filteredParts.map((part, index) => {
                    const orderStr = part.order ?? index + 1;
                    return (
                      <TableRow key={part.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                        <TableCell className="px-4 py-3 font-mono text-[12px] text-slate-400 align-middle">
                          {orderStr}
                        </TableCell>
                        <TableCell className="py-3 font-medium text-slate-800 align-middle">
                          {part.name}
                        </TableCell>
                        <TableCell className="py-3 text-slate-500 align-middle">
                          {part.skill || '—'}
                        </TableCell>
                        <TableCell className="py-3 text-slate-600 align-middle text-right font-medium font-mono text-[12px]">
                          {part.passageCount || '—'}
                        </TableCell>
                        <TableCell className="py-3 text-slate-600 align-middle text-right font-medium font-mono text-[12px]">
                          {part.questionCount || '—'}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </div>
      
    </div>
  );
}
