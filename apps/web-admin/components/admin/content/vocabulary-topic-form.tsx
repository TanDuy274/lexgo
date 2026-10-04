'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { VocabTopic } from '@/components/admin/content/vocabulary-topics-tab';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

import { VOCAB_LANGUAGES } from './vocab-languages';

const LANGUAGES: Record<string, string> = Object.fromEntries(VOCAB_LANGUAGES.map((l) => [l.code, l.label]));

interface VocabularyTopicFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData?: VocabTopic;
  onSuccess: () => void;
}

export function VocabularyTopicForm({ open, onOpenChange, initialData, onSuccess }: VocabularyTopicFormProps) {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    language: 'en',
  });

  useEffect(() => {
    if (open) {
      if (initialData) {
        setFormData({
          code: initialData.code || '',
          name: initialData.name || '',
          language: initialData.language || 'en',
        });
      } else {
        setFormData({
          code: '',
          name: '',
          language: 'en',
        });
      }
    }
  }, [open, initialData]);

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.code || !formData.name) {
      toast.error('Nhập đủ mã và tên chủ đề.');
      return;
    }

    setLoading(true);
    try {
      if (initialData?.id) {
        await fetchApi(`/content-svc/taxonomy/vocab-topics/${initialData.id}`, {
          method: 'PATCH',
          body: JSON.stringify(formData),
        });
      } else {
        await fetchApi(`/content-svc/taxonomy/vocab-topics`, {
          method: 'POST',
          body: JSON.stringify(formData),
        });
      }
      onSuccess();
      onOpenChange(false);
    } catch (error) {
      // Lý do (vd. trùng mã) đã hiện toast từ fetchApi
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{initialData ? 'Sửa chủ đề' : 'Thêm chủ đề'}</DialogTitle>
          <DialogDescription>Chủ đề dùng để phân loại và nhóm các từ vựng.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>
              Mã chủ đề <span className="text-destructive">*</span>
            </Label>
            <Input
              value={formData.code}
              onChange={(e) => handleChange('code', e.target.value)}
              placeholder="VD: travel_basic"
            />
            <p className="text-xs text-muted-foreground">Viết liền không dấu, dùng để định danh duy nhất.</p>
          </div>

          <div className="flex flex-col gap-2">
            <Label>
              Tên chủ đề <span className="text-destructive">*</span>
            </Label>
            <Input
              value={formData.name}
              onChange={(e) => handleChange('name', e.target.value)}
              placeholder="VD: Du lịch cơ bản"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>Ngôn ngữ</Label>
            <Select value={formData.language} onValueChange={(v) => handleChange('language', v || '')}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Chọn ngôn ngữ">
                  {(val) => (val ? LANGUAGES[val as string] || val : 'Chọn ngôn ngữ')}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {Object.entries(LANGUAGES).map(([k, v]) => (
                  <SelectItem key={k} value={k}>{v}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? 'Đang lưu…' : 'Lưu chủ đề'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
