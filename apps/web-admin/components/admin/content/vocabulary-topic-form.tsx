'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { VocabTopic } from '@/components/admin/content/vocabulary-topics-tab';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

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
      alert('Vui lòng nhập đầy đủ mã và tên chủ đề!');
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
      console.error(error);
      alert('Đã có lỗi xảy ra. Có thể mã chủ đề (code) đã bị trùng.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md w-full bg-white p-0 overflow-hidden rounded-xl border-slate-200">
        <DialogHeader className="px-6 py-4 border-b border-slate-100 bg-slate-50/50">
          <DialogTitle className="text-xl font-semibold text-slate-800">
            {initialData ? 'Chỉnh sửa chủ đề' : 'Thêm chủ đề mới'}
          </DialogTitle>
          <DialogDescription className="text-slate-500 text-sm mt-1">
            Chủ đề từ vựng được sử dụng để phân loại và nhóm các từ vựng lại với nhau.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit}>
          <div className="px-6 py-5 space-y-5 max-h-[70vh] overflow-y-auto">
            
            <div className="space-y-2">
              <Label className="text-slate-700 font-medium">Mã chủ đề (Code) <span className="text-red-500">*</span></Label>
              <Input 
                value={formData.code} 
                onChange={(e) => handleChange('code', e.target.value)} 
                placeholder="VD: topic_family, travel_basic..." 
                className="border-slate-200 focus-visible:ring-indigo-500"
              />
              <p className="text-xs text-slate-400">Viết liền không dấu, dùng để định danh duy nhất.</p>
            </div>

            <div className="space-y-2">
              <Label className="text-slate-700 font-medium">Tên chủ đề <span className="text-red-500">*</span></Label>
              <Input 
                value={formData.name} 
                onChange={(e) => handleChange('name', e.target.value)} 
                placeholder="VD: Gia đình, Du lịch cơ bản..." 
                className="border-slate-200 focus-visible:ring-indigo-500"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-slate-700 font-medium">Ngôn ngữ</Label>
              <Select value={formData.language} onValueChange={(v) => handleChange('language', v || '')}>
                <SelectTrigger className="border-slate-200 focus:ring-indigo-500">
                  <SelectValue placeholder="Chọn ngôn ngữ">
                    {(val) => {
                      const labels: Record<string, string> = {
                        en: 'Tiếng Anh', vi: 'Tiếng Việt', ja: 'Tiếng Nhật'
                      };
                      return val ? labels[val as string] || val : 'Chọn ngôn ngữ';
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">Tiếng Anh</SelectItem>
                  <SelectItem value="vi">Tiếng Việt</SelectItem>
                  <SelectItem value="ja">Tiếng Nhật</SelectItem>
                </SelectContent>
              </Select>
            </div>
            
          </div>

          <DialogFooter className="px-6 py-4 border-t border-slate-100 bg-slate-50/50">
            <Button 
              type="button" 
              variant="outline" 
              onClick={() => onOpenChange(false)}
              className="border-slate-200 hover:bg-slate-100 text-slate-600"
            >
              Hủy
            </Button>
            <Button 
              type="submit" 
              disabled={loading}
              className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm"
            >
              {loading ? 'Đang lưu...' : 'Lưu chủ đề'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
