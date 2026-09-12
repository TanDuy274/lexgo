'use client';

import { useState, useMemo, Fragment } from 'react';
import { Search, X, Image as ImageIcon, AudioLines, ChevronDown, ChevronRight, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const BANK_PAGE_SIZE = 15;

export type SkillFilter = 'all' | 'listening' | 'reading';
export type DifficultyFilter = 'all' | 'easy' | 'medium' | 'hard';

export interface QuestionBankFilters {
  skill: SkillFilter;
  partId: string;
  difficulty: DifficultyFilter;
  search: string;
  page: number;
}

interface QuestionBankProps {
  allQuestions: any[];
  parts: any[];
  filters: QuestionBankFilters;
  onFiltersChange: (patch: Partial<QuestionBankFilters>) => void;
  selected: string[];
  onToggle: (ids: string[]) => void;
  onPreview?: (data: any, type: 'question' | 'passage') => void;
  examId?: string;
}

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

type GroupedItem =
  | { type: 'question'; id: string; question: any }
  | { type: 'passage'; id: string; passage: any; questions: any[] };

export function QuestionBank({
  allQuestions,
  parts,
  filters,
  onFiltersChange,
  selected,
  onToggle,
  onPreview,
  examId,
}: QuestionBankProps) {
  const { skill, partId, difficulty, search, page } = filters;

  // Parts belonging to the selected exam and skill
  const filteredParts = useMemo(() => {
    let p = parts;
    if (examId) p = p.filter((x) => String(x.exam?.id || x.examId) === String(examId));
    if (skill !== 'all') p = p.filter((x) => x.skill?.toLowerCase() === skill);
    return p;
  }, [parts, skill, examId]);

  // Map to quickly check if a part belongs to the current exam
  const partExamMap = useMemo(() => {
    const map = new Map<number, string>();
    parts.forEach((p) => map.set(p.id, String(p.exam?.id || p.examId)));
    return map;
  }, [parts]);

  // Rows matching all filters
  const bankQuestions = useMemo(() => {
    const qSearch = search.trim().toLowerCase();
    return allQuestions.filter((item) => {
      const qPartId = item.part?.id || item.partId;
      
      // Filter by exam
      if (examId && qPartId && partExamMap.get(qPartId) !== String(examId)) return false;

      if (skill !== 'all') {
        if ((item.part?.skill || '').toLowerCase() !== skill) return false;
      }
      if (partId !== 'all') {
        if (item.part?.id !== Number(partId) && item.partId !== Number(partId)) return false;
      }
      if (difficulty !== 'all') {
        if (item.difficulty !== difficulty) return false;
      }
      if (qSearch) {
        const text = stripHtml(item.content || item.stem || '').toLowerCase();
        const passageText = stripHtml(item.passage?.content || '').toLowerCase();
        if (!text.includes(qSearch) && !passageText.includes(qSearch)) return false;
      }
      return true;
    });
  }, [allQuestions, skill, partId, difficulty, search, examId, partExamMap]);

  // Group by passage or standalone
  const groupedRows = useMemo(() => {
    const groups: GroupedItem[] = [];
    const passageMap = new Map<number, { passage: any; questions: any[] }>();

    for (const q of bankQuestions) {
      if (q.passage) {
        const pId = q.passage.id;
        if (!passageMap.has(pId)) {
          passageMap.set(pId, { passage: q.passage, questions: [] });
        }
        passageMap.get(pId)!.questions.push(q);
      } else {
        groups.push({ type: 'question', id: `q-${q.id}`, question: q });
      }
    }

    for (const [pId, data] of passageMap.entries()) {
      groups.push({ type: 'passage', id: `p-${pId}`, passage: data.passage, questions: data.questions });
    }

    // Sort: put passages first? Or keep original order (which is by created_at desc)
    // Actually we can sort them by the maximum ID among their questions (descending) to roughly match creation order
    groups.sort((a, b) => {
      const getLatestId = (item: GroupedItem) => {
        if (item.type === 'question') return item.question.id;
        return Math.max(...item.questions.map(q => q.id));
      };
      // Simple string comparison for UUIDs might not be chronologically perfect, 
      // but assuming the backend returned them sorted, maintaining relative order is tricky.
      // We'll just append them.
      return 0; // Maintain insertion order
    });

    return groups;
  }, [bankQuestions]);

  const totalPages = Math.max(1, Math.ceil(groupedRows.length / BANK_PAGE_SIZE));
  const pagedRows = groupedRows.slice((page - 1) * BANK_PAGE_SIZE, page * BANK_PAGE_SIZE);

  const hasActiveFilters = skill !== 'all' || partId !== 'all' || difficulty !== 'all' || !!search.trim();

  const clearFilters = () =>
    onFiltersChange({ skill: 'all', partId: 'all', difficulty: 'all', search: '', page: 1 });

  const skillLabel =
    skill === 'all' ? 'Tất cả KN' : skill === 'listening' ? 'Listening' : 'Reading';

  const partLabel =
    partId === 'all'
      ? 'Tất cả Part'
      : filteredParts.find((p) => String(p.id) === partId)?.name || `Part ${partId}`;

  const diffLabel =
    difficulty === 'all' ? 'Mức độ' : difficulty === 'easy' ? 'Dễ' : difficulty === 'hard' ? 'Khó' : 'Vừa';

  // Toggle state for passage expansion
  const [expandedPassages, setExpandedPassages] = useState<Set<string>>(new Set());
  const toggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedPassages((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="bg-white rounded-lg border border-slate-200 shadow-sm flex flex-col overflow-hidden h-full max-h-[800px]">
      {/* Toolbar */}
      <div className="border-b border-slate-100 px-5 py-3.5 space-y-3 bg-slate-50/50 shrink-0">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-800 text-[15px]">
            Ngân hàng câu hỏi
            <span className="ml-2 text-[11px] font-normal text-slate-400">(đã duyệt)</span>
          </h2>
          <span className="text-[12px] text-slate-500 bg-white border border-slate-200 px-2.5 py-1 rounded-md font-mono">
            {groupedRows.length} mục
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Skill filter */}
          <Select
            value={skill}
            onValueChange={(v: any) => onFiltersChange({ skill: v || 'all', partId: 'all', page: 1 })}
          >
            <SelectTrigger className="w-[110px] bg-white h-8 text-[12px] border-slate-200">
              <SelectValue placeholder="Kỹ năng">{skillLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-[12px]">Tất cả kỹ năng</SelectItem>
              <SelectItem value="listening" className="text-[12px]">Listening</SelectItem>
              <SelectItem value="reading" className="text-[12px]">Reading</SelectItem>
            </SelectContent>
          </Select>

          {/* Part filter */}
          <Select
            value={partId}
            onValueChange={(v) => onFiltersChange({ partId: v || 'all', page: 1 })}
          >
            <SelectTrigger className="w-[180px] bg-white h-8 text-[12px] border-slate-200">
              <div className="truncate text-left w-full"><SelectValue placeholder="Part">{partLabel}</SelectValue></div>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-[12px]">Tất cả Part</SelectItem>
              {filteredParts.map((p) => (
                <SelectItem key={p.id} value={String(p.id)} className="text-[12px]">
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Difficulty filter */}
          <Select
            value={difficulty}
            onValueChange={(v: any) => onFiltersChange({ difficulty: v || 'all', page: 1 })}
          >
            <SelectTrigger className="w-[100px] bg-white h-8 text-[12px] border-slate-200">
              <SelectValue placeholder="Độ khó">{diffLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-[12px]">Mức độ</SelectItem>
              <SelectItem value="easy" className="text-[12px]">Dễ</SelectItem>
              <SelectItem value="medium" className="text-[12px]">Vừa</SelectItem>
              <SelectItem value="hard" className="text-[12px]">Khó</SelectItem>
            </SelectContent>
          </Select>

          {/* Search */}
          <div className="relative flex-1 min-w-[140px]">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              type="search"
              placeholder="Tìm nội dung..."
              value={search}
              onChange={(e) => onFiltersChange({ search: e.target.value, page: 1 })}
              className="w-full pl-8 pr-3 h-8 text-[12px] rounded-md border border-slate-200 bg-white shadow-sm outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-colors"
            />
          </div>

          {/* Clear */}
          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="inline-flex items-center justify-center w-8 h-8 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-50 transition-colors"
              title="Xóa lọc"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto bg-white">
        <Table className="w-full text-sm">
          <TableHeader className="sticky top-0 bg-white z-10 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
            <TableRow className="hover:bg-transparent border-b-slate-100">
              <TableHead className="w-10 text-center px-3">
                <Checkbox
                  checked={
                    pagedRows.length > 0 &&
                    pagedRows.every((item) => {
                      if (item.type === 'question') return selected.includes(item.question.id);
                      return item.questions.every((q) => selected.includes(q.id));
                    })
                  }
                  onCheckedChange={(checked) => {
                    const idsToToggle = pagedRows.flatMap((item) => {
                      if (item.type === 'question') return [item.question.id];
                      return item.questions.map((q) => q.id);
                    });
                    
                    if (checked) {
                      const unselectedIds = idsToToggle.filter(id => !selected.includes(id));
                      if (unselectedIds.length > 0) onToggle(unselectedIds);
                    } else {
                      const selectedIds = idsToToggle.filter(id => selected.includes(id));
                      if (selectedIds.length > 0) onToggle(selectedIds);
                    }
                  }}
                  className="border-slate-300"
                />
              </TableHead>
              <TableHead className="w-10 px-0" />
              <TableHead className="font-medium text-slate-400 text-[12px] py-3">NỘI DUNG</TableHead>
              <TableHead className="w-24 font-medium text-slate-400 text-[12px] py-3">PART</TableHead>
              <TableHead className="w-20 font-medium text-slate-400 text-[12px] py-3 text-center">ĐỘ KHÓ</TableHead>
              <TableHead className="w-12 text-center" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pagedRows.map((item) => {
              if (item.type === 'question') {
                const q = item.question;
                const isSelected = selected.includes(q.id);
                const previewText = stripHtml(q.content || q.stem || '') || 'Chỉ có âm thanh/hình ảnh';
                const hasImage = !!q.imageUrl || (q.content && q.content.includes('<img'));
                const hasAudio = !!q.audioUrl;

                return (
                  <TableRow
                    key={item.id}
                    onClick={() => onToggle([q.id])}
                    className={`cursor-pointer transition-colors border-b-slate-100/60 ${
                      isSelected ? 'bg-indigo-50/60 hover:bg-indigo-50' : 'hover:bg-slate-50 group'
                    }`}
                  >
                    <TableCell className="text-center align-middle py-3 px-3">
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => onToggle([q.id])}
                        className={`transition-colors ${
                          isSelected ? 'border-indigo-600 bg-indigo-600' : 'border-slate-300 group-hover:border-slate-400'
                        }`}
                      />
                    </TableCell>
                    <TableCell className="px-0 align-middle">
                      <div className="flex items-center gap-1 text-slate-400">
                        {hasImage && <span title="Có hình ảnh"><ImageIcon className="w-3.5 h-3.5 text-blue-500" /></span>}
                        {hasAudio && <span title="Có âm thanh"><AudioLines className="w-3.5 h-3.5 text-amber-500" /></span>}
                      </div>
                    </TableCell>
                    <TableCell className="align-middle py-3 text-[13px] text-slate-700 font-medium">
                      <div className="line-clamp-2 leading-relaxed max-w-[320px]" title={previewText}>
                        {previewText}
                      </div>
                    </TableCell>
                    <TableCell className="align-middle py-3 text-[13px] text-slate-500">
                      {q.part?.name || (q.partId ? `Part ${q.partId}` : '—')}
                    </TableCell>
                    <TableCell className="align-middle py-3 text-[13px] text-slate-500 text-center">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[11px] font-medium ${
                          q.difficulty === 'easy'
                            ? 'bg-emerald-50 text-emerald-700'
                            : q.difficulty === 'hard'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {q.difficulty === 'easy' ? 'Dễ' : q.difficulty === 'hard' ? 'Khó' : 'Vừa'}
                      </span>
                    </TableCell>
                    <TableCell className="align-middle py-3 text-center">
                      <button 
                        className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors"
                        onClick={(e) => { e.stopPropagation(); onPreview?.(q, 'question'); }}
                        title="Xem chi tiết"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </TableCell>
                  </TableRow>
                );
              } else {
                // Passage Card
                const p = item.passage;
                const qs = item.questions;
                const qIds = qs.map((q) => q.id);
                // Selected if ALL questions in passage are selected
                const isSelected = qIds.every((id) => selected.includes(id));
                const isPartial = !isSelected && qIds.some((id) => selected.includes(id));
                
                const isExpanded = expandedPassages.has(item.id);
                const previewText = stripHtml(p.content || p.title || '') || 'Chỉ có âm thanh/hình ảnh';
                const hasImage = !!p.imageUrl || (p.content && p.content.includes('<img'));
                const hasAudio = !!p.audioUrl;

                return (
                  <Fragment key={item.id}>
                    <TableRow
                      onClick={() => onToggle(qIds)}
                      className={`cursor-pointer transition-colors border-b-slate-100/60 ${
                        isSelected ? 'bg-indigo-50/80 hover:bg-indigo-100/80' : isPartial ? 'bg-indigo-50/30' : 'bg-slate-50/50 hover:bg-slate-100/50 group'
                      }`}
                    >
                      <TableCell className="text-center align-middle py-3 px-3">
                        <Checkbox
                          checked={isSelected || isPartial}
                          onCheckedChange={() => onToggle(qIds)}
                          className={`transition-colors ${
                            isSelected ? 'border-indigo-600 bg-indigo-600' : isPartial ? 'border-indigo-400 bg-indigo-400/50' : 'border-slate-300 group-hover:border-slate-400'
                          }`}
                        />
                      </TableCell>
                      <TableCell className="px-0 align-middle">
                        <div className="flex items-center gap-1 text-slate-400">
                          {hasImage && <span title="Có hình ảnh"><ImageIcon className="w-3.5 h-3.5 text-blue-500" /></span>}
                          {hasAudio && <span title="Có âm thanh"><AudioLines className="w-3.5 h-3.5 text-amber-500" /></span>}
                        </div>
                      </TableCell>
                      <TableCell className="align-middle py-3 text-[13px] text-slate-800 font-semibold">
                        <div className="flex items-center gap-2">
                          <span className="bg-slate-200 text-slate-600 text-[10px] uppercase font-bold px-1.5 py-0.5 rounded shrink-0">Passage</span>
                          <span className="text-indigo-600 bg-indigo-50 text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0">
                            {qs.length} câu
                          </span>
                        </div>
                        <div className="line-clamp-2 leading-relaxed max-w-[320px] mt-1.5 text-slate-600 font-medium" title={previewText}>
                          {previewText}
                        </div>
                      </TableCell>
                      <TableCell className="align-middle py-3 text-[13px] text-slate-500">
                        {qs[0]?.part?.name || (qs[0]?.partId ? `Part ${qs[0]?.partId}` : '—')}
                      </TableCell>
                      <TableCell className="align-middle py-3 text-[13px] text-slate-500 text-center">
                        <span className="inline-block px-1.5 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-600">
                          Đa dạng
                        </span>
                      </TableCell>
                      <TableCell className="align-middle py-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button 
                            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors"
                            onClick={(e) => { e.stopPropagation(); onPreview?.(item, 'passage'); }}
                            title="Xem passage"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button 
                            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-md transition-colors"
                            onClick={(e) => toggleExpand(item.id, e)}
                          >
                            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                          </button>
                        </div>
                      </TableCell>
                    </TableRow>

                    {/* Expanded child questions */}
                    {isExpanded && qs.map((q, idx) => {
                       const previewQ = stripHtml(q.content || q.stem || '') || 'Audio / Image';
                       return (
                        <TableRow key={q.id} className="bg-slate-50/30 border-b-slate-100/30">
                          <TableCell className="px-3" />
                          <TableCell className="px-0 text-center">
                             <div className="w-1.5 h-1.5 rounded-full bg-slate-300 mx-auto" />
                          </TableCell>
                          <TableCell colSpan={2} className="py-2.5">
                            <div className="flex items-start gap-2">
                              <span className="text-[11px] font-mono text-slate-400 pt-0.5 shrink-0">
                                {idx + 1}.
                              </span>
                              <span className="text-[12.5px] text-slate-600 truncate max-w-[320px] block" title={previewQ}>{previewQ}</span>
                            </div>
                          </TableCell>
                          <TableCell className="py-2.5 text-center">
                             <span
                                className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                  q.difficulty === 'easy'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : q.difficulty === 'hard'
                                    ? 'bg-rose-50 text-rose-700'
                                    : 'bg-amber-50 text-amber-700'
                                }`}
                              >
                                {q.difficulty === 'easy' ? 'Dễ' : q.difficulty === 'hard' ? 'Khó' : 'Vừa'}
                              </span>
                          </TableCell>
                          <TableCell className="py-2.5 text-center">
                            <button 
                              className="p-1 text-slate-300 hover:text-indigo-600 transition-colors"
                              onClick={(e) => { e.stopPropagation(); onPreview?.(q, 'question'); }}
                              title="Xem chi tiết"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          </TableCell>
                        </TableRow>
                       );
                    })}
                  </Fragment>
                );
              }
            })}
            {pagedRows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-16 text-slate-400">
                  {bankQuestions.length === 0
                    ? 'Không tìm thấy câu hỏi nào phù hợp với bộ lọc.'
                    : 'Không có dữ liệu.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="p-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/30 shrink-0">
          <span className="text-[12px] text-slate-500 font-medium">
            Hiển thị {(page - 1) * BANK_PAGE_SIZE + 1}–
            {Math.min(page * BANK_PAGE_SIZE, groupedRows.length)} / {groupedRows.length} mục
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onFiltersChange({ page: Math.max(1, page - 1) })}
              disabled={page === 1}
              className="h-7 px-3 text-[12px] bg-white text-slate-600 border-slate-200"
            >
              Trước
            </Button>
            
            <div className="flex items-center gap-1 px-1">
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                // Calculate which pages to show (max 5)
                let pageNum = i + 1;
                if (totalPages > 5) {
                  if (page > 3 && page < totalPages - 1) {
                    pageNum = page - 2 + i;
                  } else if (page >= totalPages - 1) {
                    pageNum = totalPages - 4 + i;
                  }
                }
                
                const isCurrent = pageNum === page;
                return (
                  <Button
                    key={pageNum}
                    variant={isCurrent ? "default" : "outline"}
                    size="sm"
                    onClick={() => onFiltersChange({ page: pageNum })}
                    className={`h-7 w-7 p-0 text-[12px] ${
                      isCurrent 
                        ? "bg-indigo-600 text-white hover:bg-indigo-700" 
                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {pageNum}
                  </Button>
                );
              })}
              {totalPages > 5 && page < totalPages - 2 && (
                <span className="text-slate-400 px-1 text-[12px]">...</span>
              )}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => onFiltersChange({ page: Math.min(totalPages, page + 1) })}
              disabled={page === totalPages}
              className="h-7 px-3 text-[12px] bg-white text-slate-600 border-slate-200"
            >
              Sau
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
