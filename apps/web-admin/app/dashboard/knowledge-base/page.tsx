'use client';

import { useState, useEffect } from 'react';
import { CreateRuleModal } from './components/CreateRuleModal';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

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

  const fetchRules = async () => {
    try {
      setLoading(true);
      const res = await fetch('/admin/api/knowledge-base');
      if (res.ok) {
        const data = await res.json();
        setRules(data);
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

  const handleDelete = async (id: string) => {
    if (!confirm('Bạn có chắc chắn muốn xóa tài liệu này?')) return;
    
    try {
      const res = await fetch(`/admin/api/knowledge-base/${id}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success('Xóa thành công');
        fetchRules();
      } else {
        toast.error('Xóa thất bại');
      }
    } catch (error) {
      console.error(error);
      toast.error('Có lỗi xảy ra');
    }
  };

  return (
    <div className="flex-1 space-y-4 p-8 pt-6">
      <div className="flex items-center justify-between space-y-2">
        <h2 className="text-3xl font-bold tracking-tight">RAG Knowledge Base</h2>
        <div className="flex items-center space-x-2">
          <CreateRuleModal onSuccess={fetchRules} />
        </div>
      </div>
      
      <p className="text-muted-foreground">
        Quản lý các tài liệu ngữ pháp, từ vựng để hỗ trợ AI giải thích câu hỏi TOEIC. Dữ liệu sẽ tự động được nhúng (embed) thành vector 768 chiều.
      </p>

      {loading ? (
        <div className="py-10 text-center">Đang tải dữ liệu...</div>
      ) : rules.length === 0 ? (
        <div className="py-10 text-center border rounded-lg bg-muted/20">
          Chưa có tài liệu nào. Bấm "Thêm mới" để tạo tài liệu đầu tiên.
        </div>
      ) : (
        <div className="rounded-md border">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/50 border-b">
              <tr>
                <th className="px-4 py-3 font-medium">Tiêu đề</th>
                <th className="px-4 py-3 font-medium hidden md:table-cell">Nội dung trích dẫn</th>
                <th className="px-4 py-3 font-medium">Ngày cập nhật</th>
                <th className="px-4 py-3 font-medium text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule.id} className="border-b last:border-0 hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium">{rule.title}</td>
                  <td className="px-4 py-3 text-muted-foreground hidden md:table-cell max-w-[400px] truncate">
                    {rule.content}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {new Date(rule.updatedAt).toLocaleDateString('vi-VN')}
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <CreateRuleModal onSuccess={fetchRules} rule={rule} />
                    <Button variant="destructive" size="sm" onClick={() => handleDelete(rule.id)}>
                      Xóa
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
