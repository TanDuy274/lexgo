'use client';

import { BookA, Check, Pencil, Trash2, Volume2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState, RowsSkeleton } from '@/components/lexgo/empty-state';
import { ReviewBadge } from '@/components/admin/status';
import type { ReviewStatus } from '@/lib/content';
import { cn } from '@/lib/utils';
import type { Collocation, RelatedWord } from './related-words-field';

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

export type Vocabulary = {
  id: string;
  word: string;
  language?: string;
  pronunciation?: string;
  /** Phiên âm theo giọng: { us, uk } */
  pronunciationVariants?: Record<string, string>;
  pos?: string;
  partOfSpeech?: string;
  meaningVi?: string;
  meaningEn?: string;
  example?: string;
  exampleSentence?: string;
  exampleTranslation?: string | null;
  wordFamily?: RelatedWord[];
  synonyms?: RelatedWord[];
  antonyms?: RelatedWord[];
  collocations?: Collocation[];
  topic?: string | { id: number; name: string };
  topicId?: number;
  difficulty?: string;
  audioUrl?: string;
  audioVariants?: Record<string, string>;
  reviewStatus?: string;
  isAiGenerated?: boolean;
  /** Admin: số liệu học trên mọi học viên (null = chưa ai học) */
  learning?: { learners: number; mastered: number; wrongRate: number | null } | null;
  createdAt?: string;
};

export const topicName = (v: Vocabulary) =>
  typeof v.topic === 'string' ? v.topic : v.topic?.name;

/** Nhãn "AI" cạnh từ do AI sinh */
export function AiTag() {
  return (
    <span
      title="Tạo bởi AI"
      className="rounded bg-secondary/15 px-1 text-[10px] font-semibold text-secondary uppercase"
    >
      AI
    </span>
  );
}

/** Ô "từ": từ + nhãn AI, dưới là loại từ · phiên âm */
export function WordCell({ item }: { item: Vocabulary }) {
  const pos = item.partOfSpeech || item.pos;
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="flex items-center gap-1.5 font-medium">
        {item.word}
        {item.isAiGenerated && <AiTag />}
      </span>
      <span className="truncate text-xs text-muted-foreground">
        {[pos, item.pronunciation].filter(Boolean).join(' · ') || '—'}
      </span>
    </div>
  );
}

export function AudioButton({ url }: { url?: string }) {
  return url ? (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Nghe phát âm"
      title="Nghe phát âm"
      onClick={(e) => {
        e.stopPropagation();
        playAudio(url);
      }}
    >
      <Volume2 />
    </Button>
  ) : (
    <span title="Chưa có audio" className="inline-flex size-8 items-center justify-center text-muted-foreground/40">
      <Volume2 className="size-4" />
    </span>
  );
}

interface VocabularyTableProps {
  vocabulary: Vocabulary[];
  loading: boolean;
  filtered?: boolean;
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
  filtered,
  onEdit,
  onDelete,
  selectedIds = [],
  onSelect,
  onSelectAll,
  onView,
  onReview,
}: VocabularyTableProps) {
  const allSelected = vocabulary.length > 0 && vocabulary.every((v) => selectedIds.includes(v.id));
  const someSelected = vocabulary.some((v) => selectedIds.includes(v.id));

  if (loading && vocabulary.length === 0) {
    return (
      <div className="p-4">
        <RowsSkeleton rows={8} />
      </div>
    );
  }

  if (vocabulary.length === 0) {
    return (
      <div className="p-6">
        <EmptyState
          icon={BookA}
          message={filtered ? 'Không có từ nào khớp bộ lọc.' : 'Kho chưa có từ vựng nào.'}
        />
      </div>
    );
  }

  return (
    <div className={cn('overflow-x-auto transition-opacity', loading && 'opacity-60')}>
      <table className="w-full text-sm">
        <thead>
          <tr className="h-9 border-b bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
            <th className="w-10 pl-3">
              <Checkbox
                aria-label="Chọn tất cả"
                checked={allSelected}
                indeterminate={!allSelected && someSelected}
                onCheckedChange={(checked) => onSelectAll?.(!!checked)}
              />
            </th>
            <th className="w-52 px-2">Từ</th>
            <th className="px-2">Nghĩa · ví dụ</th>
            <th className="w-32 px-2">Chủ đề</th>
            <th className="w-16 px-2">Cấp độ</th>
            <th className="w-12 px-2">Audio</th>
            <th className="w-28 px-2" title="Số học viên đang học từ · tỉ lệ trả lời sai">Học viên</th>
            <th className="w-28 px-2">Trạng thái</th>
            <th className="w-28" />
          </tr>
        </thead>
        <tbody>
          {vocabulary.map((item) => {
            const status = (item.reviewStatus || 'pending').toLowerCase() as ReviewStatus;
            const isSelected = selectedIds.includes(item.id);
            const example = item.exampleSentence || item.example;
            return (
              <tr
                key={item.id}
                className={cn(
                  'cursor-pointer border-b align-top transition-colors last:border-0 hover:bg-muted/40',
                  isSelected && 'bg-primary/5',
                )}
                onClick={() => onView?.(item)}
              >
                <td className="py-3 pl-3" onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    aria-label={`Chọn ${item.word}`}
                    checked={isSelected}
                    onCheckedChange={(checked) => onSelect?.(item.id, !!checked)}
                  />
                </td>
                <td className="px-2 py-2.5">
                  <WordCell item={item} />
                </td>
                <td className="max-w-0 px-2 py-2.5">
                  <div className="truncate">
                    {item.meaningVi || <span className="text-destructive">Thiếu nghĩa</span>}
                  </div>
                  {example && (
                    <div className="truncate text-xs text-muted-foreground italic" title={example}>
                      {example}
                    </div>
                  )}
                </td>
                <td className="px-2 py-2.5">
                  {topicName(item) ? (
                    <Badge variant="outline" className="max-w-full truncate font-normal">
                      {topicName(item)}
                    </Badge>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-2 py-2.5 font-mono text-xs font-semibold">
                  {item.difficulty || <span className="font-sans text-muted-foreground">—</span>}
                </td>
                <td className="px-2 py-1.5">
                  <AudioButton url={item.audioUrl} />
                </td>
                <td className="px-2 py-2.5 text-xs tabular-nums">
                  {item.learning ? (
                    <span
                      className={cn(
                        (item.learning.wrongRate ?? 0) >= 0.5 && 'font-semibold text-destructive',
                      )}
                      title={`${item.learning.learners} học viên · ${item.learning.mastered} đã thuộc`}
                    >
                      {item.learning.learners} ·{' '}
                      {item.learning.wrongRate == null ? '—' : `${Math.round(item.learning.wrongRate * 100)}% sai`}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-2 py-2.5">
                  <ReviewBadge status={status} />
                </td>
                <td className="py-1.5 pr-2" onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-end gap-0.5">
                    {status === 'pending' && onReview && (
                      <>
                        <Button variant="ghost" size="icon-sm" aria-label="Duyệt" title="Duyệt" onClick={() => onReview(item.id, 'approved')}>
                          <Check />
                        </Button>
                        <Button variant="ghost" size="icon-sm" aria-label="Từ chối" title="Từ chối" onClick={() => onReview(item.id, 'rejected')}>
                          <X />
                        </Button>
                      </>
                    )}
                    {onEdit && (
                      <Button variant="ghost" size="icon-sm" aria-label="Sửa" title="Sửa" onClick={() => onEdit(item)}>
                        <Pencil />
                      </Button>
                    )}
                    {onDelete && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Xóa"
                        title="Xóa"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => onDelete(item.id)}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
