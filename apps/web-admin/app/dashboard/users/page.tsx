'use client';

import { useState } from 'react';
import { 
  Users, 
  TrendingUp, 
  ShieldCheck, 
  Lock,
  Search,
  MoreHorizontal
} from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const mockUsers = [
  { id: 'usr_8x9a2b', name: 'Nguyễn Văn A', email: 'nguyenvana@gmail.com', role: 'admin', plan: 'pro', tests: 45, lastScore: 850, lastActive: '2 giờ trước', status: 'active' },
  { id: 'usr_3j5k9m', name: 'Trần Thị B', email: 'tranthib@gmail.com', role: 'editor', plan: 'pro', tests: 12, lastScore: 720, lastActive: '5 phút trước', status: 'active' },
  { id: 'usr_7p1q4w', name: 'Lê Hoàng C', email: 'lehoangc@gmail.com', role: 'learner', plan: 'free', tests: 3, lastScore: 450, lastActive: '1 ngày trước', status: 'inactive' },
  { id: 'usr_9m2n5x', name: 'Phạm D', email: 'phamd@gmail.com', role: 'learner', plan: 'pro', tests: 28, lastScore: 910, lastActive: 'Vừa xong', status: 'active' },
  { id: 'usr_1v8b6t', name: 'Hoàng E', email: 'hoange@gmail.com', role: 'learner', plan: 'free', tests: 0, lastScore: 0, lastActive: '1 tuần trước', status: 'locked' },
];

const roleLabel: Record<string, string> = {
  admin: 'Quản trị',
  editor: 'Biên tập',
  learner: 'Học viên',
};

export default function UsersPage() {
  const [role, setRole] = useState('all');
  
  const rows = mockUsers.filter((u) => role === 'all' || u.role === role);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Users</h2>
          <p className="mt-1 text-sm text-slate-500">Vai trò được kiểm tra ở phía máy chủ, không phải ở trình duyệt.</p>
        </div>
      </div>

      {/* StatStrip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">Tổng người dùng</p>
            <div className="w-8 h-8 rounded-lg bg-indigo-50 flex items-center justify-center">
              <Users className="w-4 h-4 text-indigo-600" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-2xl font-bold text-slate-900">2.845</p>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">Gói Pro</p>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 flex items-center justify-center">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-2xl font-bold text-slate-900">1.204</p>
            <span className="text-xs font-medium text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded-md">
              +38 tuần này
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">Biên tập viên</p>
            <div className="w-8 h-8 rounded-lg bg-amber-50 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-amber-600" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-2xl font-bold text-slate-900">2</p>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">Đang bị khoá</p>
            <div className="w-8 h-8 rounded-lg bg-rose-50 flex items-center justify-center">
              <Lock className="w-4 h-4 text-rose-600" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-2xl font-bold text-slate-900">1</p>
          </div>
        </div>
      </div>

      {/* Main Panel */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {/* Toolbar */}
        <div className="px-4 py-3 flex items-center justify-between bg-slate-50/50 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-slate-600">Vai trò</span>
            <Select value={role} onValueChange={(val) => setRole(val || 'all')}>
              <SelectTrigger className="w-40 h-8 bg-white text-sm shadow-sm">
                <SelectValue placeholder="Tất cả" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                <SelectItem value="admin">Quản trị</SelectItem>
                <SelectItem value="editor">Biên tập</SelectItem>
                <SelectItem value="learner">Học viên</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <span className="text-xs font-medium text-slate-500">{rows.length} người dùng</span>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <Table className="w-full text-sm">
            <TableHeader className="bg-white border-b border-slate-200">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-24 font-semibold text-slate-500 text-[11px] uppercase tracking-wider px-4 py-3 h-auto">ID</TableHead>
                <TableHead className="font-semibold text-slate-500 text-[11px] uppercase tracking-wider py-3 h-auto">Người dùng</TableHead>
                <TableHead className="w-28 font-semibold text-slate-500 text-[11px] uppercase tracking-wider py-3 h-auto">Vai trò</TableHead>
                <TableHead className="w-20 font-semibold text-slate-500 text-[11px] uppercase tracking-wider py-3 h-auto">Gói</TableHead>
                <TableHead className="w-24 font-semibold text-slate-500 text-[11px] uppercase tracking-wider py-3 h-auto text-right">Bài đã thi</TableHead>
                <TableHead className="w-32 font-semibold text-slate-500 text-[11px] uppercase tracking-wider py-3 h-auto text-right">Điểm gần nhất</TableHead>
                <TableHead className="w-32 font-semibold text-slate-500 text-[11px] uppercase tracking-wider py-3 h-auto">Hoạt động</TableHead>
                <TableHead className="w-32 font-semibold text-slate-500 text-[11px] uppercase tracking-wider py-3 h-auto">Trạng thái</TableHead>
                <TableHead className="w-12 px-2 py-3 h-auto"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((u) => {
                let statusDot = 'bg-emerald-500';
                let statusText = 'Hoạt động';
                if (u.status === 'inactive') {
                  statusDot = 'bg-slate-300';
                  statusText = 'Không hoạt động';
                } else if (u.status === 'locked') {
                  statusDot = 'bg-rose-500';
                  statusText = 'Đã khoá';
                }

                return (
                  <TableRow key={u.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                    <TableCell className="px-4 py-3 font-mono text-[12px] text-slate-400 align-middle">
                      {u.id.substring(0, 8)}
                    </TableCell>
                    <TableCell className="py-3 align-middle max-w-0">
                      <div className="truncate">
                        <span className="font-medium text-slate-900">{u.name}</span>
                        <span className="ml-2 text-slate-500 text-[13px]">{u.email}</span>
                      </div>
                    </TableCell>
                    <TableCell className="py-3 text-slate-600 align-middle">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                        u.role === 'admin' ? 'bg-indigo-50 text-indigo-700' :
                        u.role === 'editor' ? 'bg-amber-50 text-amber-700' :
                        'bg-slate-100 text-slate-600'
                      }`}>
                        {roleLabel[u.role] || u.role}
                      </span>
                    </TableCell>
                    <TableCell className="py-3 uppercase text-[11px] font-bold text-slate-500 align-middle">
                      <span className={u.plan === 'pro' ? 'text-indigo-600' : ''}>
                        {u.plan}
                      </span>
                    </TableCell>
                    <TableCell className="py-3 text-slate-600 align-middle text-right font-medium font-mono text-[13px]">
                      {u.tests}
                    </TableCell>
                    <TableCell className="py-3 text-slate-600 align-middle text-right font-medium font-mono text-[13px]">
                      {u.lastScore > 0 ? u.lastScore : '—'}
                    </TableCell>
                    <TableCell className="py-3 text-slate-500 text-[13px] align-middle whitespace-nowrap">
                      {u.lastActive}
                    </TableCell>
                    <TableCell className="py-3 align-middle whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${statusDot}`} />
                        <span className="text-[13px] text-slate-600">{statusText}</span>
                      </div>
                    </TableCell>
                    <TableCell className="py-3 px-2 align-middle text-right">
                      <button className="p-1 hover:bg-slate-200 text-slate-400 hover:text-slate-700 rounded transition-colors">
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="h-32 text-center text-slate-500">
                    Không tìm thấy người dùng nào.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
