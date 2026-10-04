'use client';

import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export type RelatedWord = { word: string; partOfSpeech?: string | null; meaningVi?: string };
export type Collocation = { phrase: string; meaningVi?: string };

/** AI trả về snake_case (part_of_speech, meaning_vi) → dạng lưu của content-svc */
export const fromAiWords = (list?: { word?: string; part_of_speech?: string | null; meaning_vi?: string }[]) =>
  (list ?? [])
    .filter((w) => w.word)
    .map((w) => ({ word: w.word!, partOfSpeech: w.part_of_speech ?? null, meaningVi: w.meaning_vi ?? '' }));
export const fromAiCollocations = (list?: { phrase?: string; meaning_vi?: string }[]) =>
  (list ?? []).filter((c) => c.phrase).map((c) => ({ phrase: c.phrase!, meaningVi: c.meaning_vi ?? '' }));

/** Bỏ dòng chưa nhập từ trước khi lưu */
export const cleanWords = (list: RelatedWord[]) => list.filter((w) => w.word.trim());
export const cleanCollocations = (list: Collocation[]) => list.filter((c) => c.phrase.trim());

/**
 * Danh sách từ liên quan (họ từ / đồng nghĩa / trái nghĩa): mỗi dòng một từ + nghĩa;
 * họ từ có thêm loại từ (carrier (n) · hãng vận chuyển).
 */
export function RelatedWordsField({
  label,
  hint,
  value,
  onChange,
  withPos = false,
  placeholder = 'VD: transport',
}: {
  label: string;
  hint?: string;
  value: RelatedWord[];
  onChange: (v: RelatedWord[]) => void;
  withPos?: boolean;
  placeholder?: string;
}) {
  const set = (i: number, patch: Partial<RelatedWord>) =>
    onChange(value.map((w, j) => (j === i ? { ...w, ...patch } : w)));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <Label>{label}</Label>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => onChange([...value, { word: '', partOfSpeech: null, meaningVi: '' }])}
        >
          <Plus /> Thêm
        </Button>
      </div>
      {value.length === 0 && <p className="text-xs text-muted-foreground">{hint ?? 'Chưa có. Bấm Thêm hoặc AI điền.'}</p>}
      {value.map((w, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <Input className="h-8 flex-1" value={w.word} placeholder={placeholder} onChange={(e) => set(i, { word: e.target.value })} />
          {withPos && (
            <Input
              className="h-8 w-20"
              value={w.partOfSpeech ?? ''}
              placeholder="loại từ"
              onChange={(e) => set(i, { partOfSpeech: e.target.value || null })}
            />
          )}
          <Input
            className="h-8 flex-1"
            value={w.meaningVi ?? ''}
            placeholder="nghĩa"
            onChange={(e) => set(i, { meaningVi: e.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Bỏ dòng"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
          >
            <X />
          </Button>
        </div>
      ))}
    </div>
  );
}

export function CollocationsField({ value, onChange }: { value: Collocation[]; onChange: (v: Collocation[]) => void }) {
  const set = (i: number, patch: Partial<Collocation>) =>
    onChange(value.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <Label>Cụm từ hay đi kèm</Label>
        <Button type="button" variant="ghost" size="xs" onClick={() => onChange([...value, { phrase: '', meaningVi: '' }])}>
          <Plus /> Thêm
        </Button>
      </div>
      {value.length === 0 && <p className="text-xs text-muted-foreground">Chưa có. Bấm Thêm hoặc AI điền.</p>}
      {value.map((c, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <Input className="h-8 flex-1" value={c.phrase} placeholder="VD: carry out" onChange={(e) => set(i, { phrase: e.target.value })} />
          <Input
            className="h-8 flex-1"
            value={c.meaningVi ?? ''}
            placeholder="nghĩa"
            onChange={(e) => set(i, { meaningVi: e.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Bỏ dòng"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
          >
            <X />
          </Button>
        </div>
      ))}
    </div>
  );
}
