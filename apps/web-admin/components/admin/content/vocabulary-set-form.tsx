'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface VocabularySetFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData?: any;
  onSuccess: () => void;
}

export function VocabularySetForm({ open, onOpenChange, initialData, onSuccess }: VocabularySetFormProps) {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
  });

  useEffect(() => {
    if (open) {
      if (initialData) {
        setFormData({
          name: initialData.name || '',
          description: initialData.description || '',
        });
      } else {
        setFormData({
          name: '',
          description: '',
        });
      }
    }
  }, [open, initialData]);

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      let res;
      if (initialData?.id) {
        res = await fetchApi(`/content-svc/vocabulary-sets/${initialData.id}`, {
          method: 'PATCH',
          body: JSON.stringify(formData),
        });
      } else {
        res = await fetchApi('/content-svc/vocabulary-sets', {
          method: 'POST',
          body: JSON.stringify({ ...formData, isSystem: true }),
        });
      }

      if (res && res.id) {
        onSuccess();
        onOpenChange(false);
      } else {
        alert('Lưu không thành công!');
      }
    } catch (error) {
      console.error(error);
      alert('Có lỗi xảy ra khi lưu bộ từ vựng.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{initialData ? 'Sửa bộ từ vựng' : 'Thêm bộ từ vựng mới'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>Tên bộ từ (Name) <span className="text-red-500">*</span></Label>
            <Input 
              value={formData.name} 
              onChange={(e) => handleChange('name', e.target.value)} 
              placeholder="e.g. Essential Business Words" 
              required 
            />
          </div>

          <div className="space-y-2">
            <Label>Mô tả (Description)</Label>
            <textarea 
              value={formData.description} 
              onChange={(e) => handleChange('description', e.target.value)} 
              placeholder="Mô tả bộ từ..." 
              className="flex min-h-[80px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>

          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Hủy</Button>
            <Button type="submit" disabled={loading}>{loading ? 'Đang lưu...' : 'Lưu'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
