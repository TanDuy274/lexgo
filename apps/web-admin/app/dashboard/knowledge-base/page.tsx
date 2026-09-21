'use client';

import { useState, useEffect } from 'react';
import { CreateRuleModal } from './components/CreateRuleModal';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from '@/components/ui/input';
import { BookOpen, Sparkles, Trash2, Eye, Search } from 'lucide-react';
import { ConfirmModal } from '@/components/admin/content/shared/confirm-modal';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface Rule {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export default function KnowledgeBasePage() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingRuleId, setDeletingRuleId] = useState<string | null>(null);
  const [viewingRule, setViewingRule] = useState<Rule | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const fetchRules = async () => {
    try {
      setLoading(true);
      const res = await fetch('/admin/api/knowledge-base');
      if (res.ok) {
        const data: Rule[] = await res.json();
        // Sắp xếp mới nhất lên đầu
        const sortedData = data.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setRules(sortedData);
      }
    } catch (error) {
      console.error('Failed to fetch knowledge base rules', error);
      toast.error('Lỗi khi tải dữ liệu');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRules();
  }, []);

  const executeDelete = async () => {
    if (!deletingRuleId) return;
    
    try {
      const res = await fetch(`/admin/api/knowledge-base/${deletingRuleId}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success('Xóa thành công');
        fetchRules();
      } else {
        toast.error('Xóa thất bại');
      }
    } catch (error) {
      console.error(error);
      toast.error('Có lỗi xảy ra');
    } finally {
      setDeletingRuleId(null);
    }
  };

  return (
    <div className="mx-auto max-w-full min-w-0 space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-primary" />
            Knowledge Base
          </h2>
          <p className="mt-1 text-sm text-slate-500 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-500" />
            Quản lý các tài liệu ngữ pháp, từ vựng để hỗ trợ AI giải thích câu hỏi TOEIC.
          </p>
        </div>
        <div className="flex items-center gap-4 w-full sm:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-500" />
            <Input
              type="text"
              placeholder="Tìm kiếm tiêu đề, nội dung..."
              className="pl-9 h-9 w-full bg-white"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <CreateRuleModal onSuccess={fetchRules} />
        </div>
      </div>

      {loading ? (
        <div className="py-10 text-center">Đang tải dữ liệu...</div>
      ) : rules.length === 0 ? (
        <div className="py-10 text-center border rounded-lg bg-muted/20">
          Chưa có tài liệu nào. Bấm "Thêm mới" để tạo tài liệu đầu tiên.
        </div>
      ) : (
        <div className="rounded-md border bg-card">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="w-[300px]">Tiêu đề</TableHead>
                <TableHead className="hidden md:table-cell">Nội dung trích dẫn</TableHead>
                <TableHead className="w-[150px]">Ngày cập nhật</TableHead>
                <TableHead className="text-right w-[150px]">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rules.filter(rule => 
                rule.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                rule.content.toLowerCase().includes(searchQuery.toLowerCase())
              ).map((rule) => (
                <TableRow key={rule.id} className="hover:bg-slate-50 group border-b-slate-100/60 cursor-pointer" onClick={() => setViewingRule(rule)}>
                  <TableCell className="font-medium">{rule.title}</TableCell>
                  <TableCell className="hidden md:table-cell text-muted-foreground max-w-[200px] lg:max-w-[400px] xl:max-w-[600px]">
                    <div className="line-clamp-2" title={rule.content}>{rule.content}</div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {new Date(rule.updatedAt).toLocaleDateString('vi-VN')}
                  </TableCell>
                  <TableCell className="py-3 align-top whitespace-nowrap text-right">
                    <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={(e) => { e.stopPropagation(); setViewingRule(rule); }} className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors" title="Xem chi tiết">
                        <Eye className="w-4 h-4" />
                      </button>
                      <div onClick={(e) => e.stopPropagation()}>
                        <CreateRuleModal onSuccess={fetchRules} rule={rule} />
                      </div>
                      <button onClick={(e) => { e.stopPropagation(); setDeletingRuleId(rule.id); }} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors" title="Xóa">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <ConfirmModal
        open={!!deletingRuleId}
        onOpenChange={(open) => { if (!open) setDeletingRuleId(null); }}
        title="Xác nhận xóa"
        description="Bạn có chắc chắn muốn xóa quy tắc này không? AI sẽ không còn sử dụng kiến thức này nữa."
        onConfirm={executeDelete}
      />

      <Dialog open={!!viewingRule} onOpenChange={(open) => { if (!open) setViewingRule(null); }}>
        <DialogContent className="sm:max-w-[700px]">
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold text-slate-800">{viewingRule?.title}</DialogTitle>
          </DialogHeader>
          <div className="mt-4 p-5 rounded-md bg-slate-50 border border-slate-200 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-700 max-h-[65vh] overflow-y-auto">
            {viewingRule?.content}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
