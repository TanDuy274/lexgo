'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Pencil, Plus } from 'lucide-react';

interface Rule {
  id: string;
  title: string;
  content: string;
}

interface Props {
  onSuccess: () => void;
  rule?: Rule;
}

export function CreateRuleModal({ onSuccess, rule }: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [title, setTitle] = useState(rule?.title || '');
  const [content, setContent] = useState(rule?.content || '');

  const isEdit = !!rule;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    
    try {
      const url = isEdit ? `/admin/api/knowledge-base/${rule.id}` : '/admin/api/knowledge-base';
      const method = isEdit ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, content }),
      });

      if (!res.ok) {
        throw new Error('Lỗi khi lưu dữ liệu');
      }

      toast.success(isEdit ? 'Đã cập nhật thành công!' : 'Đã thêm tài liệu mới!');
      setOpen(false);
      onSuccess();
      
      if (!isEdit) {
        setTitle('');
        setContent('');
      }
    } catch (error) {
      toast.error('Có lỗi xảy ra, vui lòng thử lại.');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {isEdit ? (
        <DialogTrigger className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors" title="Sửa">
          <Pencil className="w-4 h-4" />
        </DialogTrigger>
      ) : (
        <DialogTrigger className="inline-flex items-center justify-center bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer h-9 px-4 text-sm rounded-lg font-medium transition-colors">
          <Plus className="mr-1.5 h-4 w-4" /> Thêm quy tắc
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Cập nhật Quy tắc' : 'Thêm Quy tắc Ngữ pháp (RAG)'}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'Chỉnh sửa tiêu đề và nội dung. Sau khi lưu, AI sẽ tự động tạo lại embedding.'
              : 'Nhập tiêu đề và nội dung kiến thức. Nội dung sẽ được AI nhúng thành vector tự động.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="title">Tiêu đề</Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Câu điều kiện loại 1"
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="content">Nội dung chi tiết</Label>
              <textarea
                id="content"
                className="flex min-h-[200px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Giải thích chi tiết quy tắc..."
                required
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" disabled={loading || !title || !content}>
              {loading ? 'Đang lưu...' : isEdit ? 'Cập nhật' : 'Thêm mới'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
