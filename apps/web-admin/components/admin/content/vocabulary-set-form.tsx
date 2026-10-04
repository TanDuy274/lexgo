'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { VOCAB_LANGUAGES, languageOf } from './vocab-languages';
import { cn } from '@/lib/utils';

export type VocabSet = {
  id: string;
  name: string;
  description?: string | null;
  status?: 'draft' | 'published';
  groupName?: string | null;
  language?: string;
  level?: string | null;
  sortOrder?: number;
  wordCount?: number;
  pendingCount?: number;
  missingAudioCount?: number;
  /** Admin: học viên đã học ít nhất 1 từ của bộ */
  learnerCount?: number;
  sourceTestId?: string | null;
  sourceTestTitle?: string | null;
};

export function SetStatus({ status }: { status?: VocabSet['status'] }) {
  const published = status === 'published';
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap">
      <span className={cn('size-2 shrink-0 rounded-full', published ? 'bg-success' : 'bg-muted-foreground')} />
      {published ? 'Đã xuất bản' : 'Nháp'}
    </span>
  );
}

/** Lý do chưa xuất bản được (cùng điều kiện với content-svc) */
export const publishBlockers = (s: VocabSet) =>
  [
    !s.wordCount && 'chưa có từ',
    !!s.pendingCount && `${s.pendingCount} từ chưa duyệt`,
    !!s.missingAudioCount && `${s.missingAudioCount} từ thiếu audio`,
  ].filter(Boolean) as string[];

interface VocabularySetFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData?: VocabSet;
  /** Nhóm đã có, để gợi ý khi gõ */
  groups?: string[];
  onSuccess: (set?: VocabSet) => void;
}

const EMPTY = { name: '', description: '', groupName: '', language: 'en', level: '', sortOrder: '0' };

export function VocabularySetForm({ open, onOpenChange, initialData, groups = [], onSuccess }: VocabularySetFormProps) {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState(EMPTY);

  useEffect(() => {
    if (open) {
      setFormData(
        initialData
          ? {
              name: initialData.name || '',
              description: initialData.description || '',
              groupName: initialData.groupName || '',
              language: initialData.language || 'en',
              level: initialData.level || '',
              sortOrder: String(initialData.sortOrder ?? 0),
            }
          : EMPTY,
      );
    }
  }, [open, initialData]);

  const handleChange = (field: keyof typeof EMPTY, value: string) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
      // Đổi ngôn ngữ thì bỏ cấp độ của thang cũ
      ...(field === 'language' && value !== prev.language ? { level: '' } : {}),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error('Nhập tên bộ từ.');
      return;
    }
    setLoading(true);
    const body = {
      name: formData.name.trim(),
      description: formData.description,
      groupName: formData.groupName.trim() || null,
      language: formData.language,
      level: formData.level || null,
      sortOrder: Number(formData.sortOrder) || 0,
    };
    try {
      const res = initialData?.id
        ? await fetchApi(`/content-svc/vocabulary-sets/${initialData.id}`, {
            method: 'PATCH',
            body: JSON.stringify(body),
          })
        : await fetchApi('/content-svc/vocabulary-sets', {
            method: 'POST',
            body: JSON.stringify({ ...body, isSystem: true }),
          });

      if (res && res.id) {
        toast.success(initialData?.id ? `Đã lưu bộ "${body.name}"` : `Đã tạo bộ nháp "${body.name}"`, {
          description: initialData?.id ? undefined : 'Thêm từ vào bộ rồi xuất bản cho học viên.',
        });
        onSuccess(res);
        onOpenChange(false);
      } else {
        toast.error('Lưu bộ từ không thành công.');
      }
    } catch (error) {
      // Lý do đã hiện toast từ fetchApi
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const lang = languageOf(formData.language);
  // Bộ chỉ chứa từ cùng ngôn ngữ: bộ đã có từ thì không đổi ngôn ngữ (content-svc cũng chặn)
  const languageLocked = !!initialData?.id && (initialData.wordCount ?? 0) > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{initialData ? 'Sửa bộ từ' : 'Thêm bộ từ'}</DialogTitle>
          {!initialData && (
            <DialogDescription>Bộ mới ở trạng thái nháp: thêm và duyệt đủ từ rồi mới xuất bản cho học viên.</DialogDescription>
          )}
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>Tên bộ từ <span className="text-destructive">*</span></Label>
            <Input
              value={formData.name}
              onChange={(e) => handleChange('name', e.target.value)}
              placeholder="VD: Luyện Part 7 · Bộ 2"
              required
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>Mô tả</Label>
            <textarea
              value={formData.description}
              onChange={(e) => handleChange('description', e.target.value)}
              placeholder="Bộ này giúp học viên…"
              className="flex min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            />
          </div>

          <div className="grid grid-cols-[1fr_96px] gap-3">
            <div className="flex flex-col gap-2">
              <Label>Nhóm</Label>
              <Input
                list="vocab-set-groups"
                value={formData.groupName}
                onChange={(e) => handleChange('groupName', e.target.value)}
                placeholder="VD: Theo đề luyện"
              />
              <datalist id="vocab-set-groups">
                {groups.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </div>
            <div className="flex flex-col gap-2">
              <Label title="Số nhỏ hiện trước trong nhóm">Thứ tự</Label>
              <Input
                type="number"
                min={0}
                value={formData.sortOrder}
                onChange={(e) => handleChange('sortOrder', e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <Label>Ngôn ngữ</Label>
              <Select
                value={formData.language}
                disabled={languageLocked}
                onValueChange={(v) => handleChange('language', v || 'en')}
              >
                <SelectTrigger className="w-full">
                  <SelectValue>{(v) => languageOf(v as string).label}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {VOCAB_LANGUAGES.map((l) => (
                    <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label>Cấp độ ({lang.levelName})</Label>
              <Select value={formData.level || 'none'} onValueChange={(v) => handleChange('level', !v || v === 'none' ? '' : v)}>
                <SelectTrigger className="w-full">
                  <SelectValue>{(v) => (!v || v === 'none' ? 'Nhiều cấp độ' : (v as string))}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nhiều cấp độ</SelectItem>
                  {lang.levels.map((l) => (
                    <SelectItem key={l} value={l}>{l}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {languageLocked && (
            <p className="-mt-2 text-xs text-muted-foreground">
              Bộ đã có {initialData?.wordCount} từ nên không đổi được ngôn ngữ.
            </p>
          )}
          {initialData?.sourceTestTitle && (
            <p className="text-xs text-muted-foreground">
              Bộ từ của đề “{initialData.sourceTestTitle}” (học viên thấy gợi ý sau khi làm đề).
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Hủy</Button>
            <Button type="submit" disabled={loading}>{loading ? 'Đang lưu…' : 'Lưu'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
