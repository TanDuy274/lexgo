'use client';

import { useState, useEffect, useCallback } from 'react';
import { 
  Users, 
  ShieldCheck, 
  Lock,
  Search,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  UserCheck,
  UserX,
  RefreshCw,
  Shield,
  User as UserIcon,
  BookOpen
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { fetchApi } from '@/lib/api';

interface UserItem {
  id: string;
  username: string;
  name: string;
  email: string;
  role: string;
  roles?: string[];
  status: string;
  createdAt: string;
}

interface UserMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  stats?: {
    totalUsers: number;
    activeUsers: number;
    bannedUsers: number;
  };
}

const roleLabel: Record<string, string> = {
  admin: 'Quản trị viên',
  content_manager: 'Biên tập viên',
  editor: 'Biên tập viên',
  student: 'Học viên',
  learner: 'Học viên',
};

export default function UsersPage() {
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [meta, setMeta] = useState<UserMeta>({
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 1,
  });

  const [role, setRole] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (role && role !== 'all') params.set('role', role);
      if (search.trim()) params.set('search', search.trim());
      params.set('page', page.toString());
      params.set('limit', '10');

      const qs = params.toString();
      const res = await fetchApi(`/user-svc/users${qs ? `?${qs}` : ''}`);

      if (res && res.data) {
        setUsers(res.data);
        setMeta(res.meta || { total: res.data.length, page: 1, limit: 10, totalPages: 1 });
      } else {
        setUsers(Array.isArray(res) ? res : []);
      }
    } catch (error) {
      console.error('Failed to load users:', error);
      toast.error('Không thể tải danh sách người dùng từ hệ thống');
    } finally {
      setLoading(false);
    }
  }, [role, search, page]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleToggleStatus = async (user: UserItem) => {
    const newStatus = user.status === 'locked' || user.status === 'banned' ? 'active' : 'locked';
    setUpdatingId(user.id);
    try {
      await fetchApi(`/user-svc/users/admin/${user.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      });
      toast.success(`Đã ${newStatus === 'locked' ? 'khoá' : 'mở khoá'} tài khoản ${user.email}`);
      loadUsers();
    } catch (err: any) {
      console.error('Failed to update status:', err);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleChangeRole = async (user: UserItem, newRole: string) => {
    if (user.role === newRole) return;
    setUpdatingId(user.id);
    try {
      await fetchApi(`/user-svc/users/admin/${user.id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: newRole }),
      });
      toast.success(`Đã cập nhật vai trò của ${user.email} thành ${roleLabel[newRole] || newRole}`);
      loadUsers();
    } catch (err: any) {
      console.error('Failed to update role:', err);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300 pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">Quản lý Người Dùng</h2>
          <p className="mt-1 text-sm text-slate-500">Quản lý danh sách học viên, phân quyền và khoá tài khoản vi phạm.</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={loadUsers}
          disabled={loading}
          className="gap-2 bg-white shadow-sm"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
          Làm mới
        </Button>
      </div>

      {/* StatStrip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Tổng người dùng</p>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center">
              <Users className="w-4 h-4 text-indigo-600" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-extrabold text-slate-900">
              {loading ? '...' : (meta.stats?.totalUsers ?? meta.total ?? users.length)}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Đang hoạt động</p>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center">
              <UserCheck className="w-4 h-4 text-emerald-600" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-extrabold text-emerald-600">
              {loading ? '...' : (meta.stats?.activeUsers ?? users.filter(u => u.status !== 'locked').length)}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Quản trị / CM</p>
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-amber-600" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-extrabold text-slate-900">
              {loading ? '...' : users.filter(u => u.role === 'admin' || u.role === 'content_manager').length}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Đang bị khoá</p>
            <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-100 flex items-center justify-center">
              <Lock className="w-4 h-4 text-rose-600" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-extrabold text-rose-600">
              {loading ? '...' : (meta.stats?.bannedUsers ?? users.filter(u => u.status === 'locked' || u.status === 'banned').length)}
            </p>
          </div>
        </div>
      </div>

      {/* Main Panel */}
      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
        {/* Toolbar */}
        <div className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/50 border-b border-slate-100">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1 max-w-xl">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Tìm kiếm theo email, tên hoặc username..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="pl-9 bg-white h-9 text-sm border-slate-200 shadow-sm"
              />
            </div>

            {/* Role Filter */}
            <div className="flex items-center gap-2">
              <Select value={role} onValueChange={(val) => { setRole(val || 'all'); setPage(1); }}>
                <SelectTrigger className="w-44 h-9 bg-white text-sm shadow-sm border-slate-200">
                  <SelectValue placeholder="Tất cả vai trò">
                    {role === 'all' ? 'Tất cả vai trò' : (roleLabel[role] || role)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tất cả vai trò</SelectItem>
                  <SelectItem value="admin">Quản trị viên</SelectItem>
                  <SelectItem value="content_manager">Biên tập viên</SelectItem>
                  <SelectItem value="student">Học viên</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <span className="text-xs font-semibold text-slate-500">
            Hiển thị {users.length} / {meta.total} người dùng
          </span>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <Table className="w-full text-sm">
            <TableHeader className="bg-white border-b border-slate-200">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-24 font-bold text-slate-400 text-[11px] uppercase tracking-wider px-5 py-3.5 h-auto">ID</TableHead>
                <TableHead className="font-bold text-slate-400 text-[11px] uppercase tracking-wider py-3.5 h-auto">Họ & Tên / Username</TableHead>
                <TableHead className="font-bold text-slate-400 text-[11px] uppercase tracking-wider py-3.5 h-auto">Email</TableHead>
                <TableHead className="w-32 font-bold text-slate-400 text-[11px] uppercase tracking-wider py-3.5 h-auto">Vai trò</TableHead>
                <TableHead className="w-36 font-bold text-slate-400 text-[11px] uppercase tracking-wider py-3.5 h-auto">Ngày tham gia</TableHead>
                <TableHead className="w-32 font-bold text-slate-400 text-[11px] uppercase tracking-wider py-3.5 h-auto">Trạng thái</TableHead>
                <TableHead className="w-12 px-4 py-3.5 h-auto text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <TableRow key={idx}>
                    <TableCell colSpan={7} className="p-4">
                      <div className="h-6 bg-slate-100 rounded-lg animate-pulse" />
                    </TableCell>
                  </TableRow>
                ))
              ) : users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-40 text-center text-slate-400">
                    Không tìm thấy người dùng nào phù hợp với bộ lọc.
                  </TableCell>
                </TableRow>
              ) : (
                users.map((u) => {
                  const isLocked = u.status === 'locked' || u.status === 'banned';

                  return (
                    <TableRow key={u.id} className="border-b border-slate-100 hover:bg-slate-50/70 transition-colors">
                      <TableCell className="px-5 py-3.5 font-mono text-[12px] text-slate-400 align-middle">
                        {u.id.substring(0, 8)}
                      </TableCell>
                      
                      <TableCell className="py-3.5 align-middle">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 font-bold text-xs flex items-center justify-center border border-slate-200 shrink-0">
                            {u.name ? u.name.charAt(0).toUpperCase() : u.email.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900 text-sm">{u.name}</p>
                            <p className="text-xs text-slate-400 font-mono">@{u.username || 'user'}</p>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell className="py-3.5 text-slate-600 text-sm align-middle font-medium">
                        {u.email}
                      </TableCell>

                      <TableCell className="py-3.5 align-middle">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                          u.role === 'admin'
                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            : u.role === 'content_manager' || u.role === 'editor'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}>
                          {u.role === 'admin' ? (
                            <Shield className="w-3 h-3 text-indigo-600" />
                          ) : u.role === 'content_manager' ? (
                            <ShieldCheck className="w-3 h-3 text-amber-600" />
                          ) : (
                            <UserIcon className="w-3 h-3 text-slate-500" />
                          )}
                          {roleLabel[u.role] || u.role}
                        </span>
                      </TableCell>

                      <TableCell className="py-3.5 text-slate-500 text-xs align-middle whitespace-nowrap">
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString('vi-VN') : '—'}
                      </TableCell>

                      <TableCell className="py-3.5 align-middle whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${isLocked ? 'bg-rose-500 animate-pulse' : 'bg-emerald-500'}`} />
                          <span className={`text-xs font-semibold ${isLocked ? 'text-rose-600' : 'text-emerald-700'}`}>
                            {isLocked ? 'Đã khoá' : 'Hoạt động'}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell className="py-3.5 px-4 align-middle text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            disabled={updatingId === u.id}
                            className="h-8 w-8 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48 shadow-lg border-slate-200">
                            <DropdownMenuGroup>
                              <DropdownMenuLabel className="text-xs font-bold text-slate-400 uppercase">Hành động</DropdownMenuLabel>
                              
                              <DropdownMenuItem
                                onClick={() => handleToggleStatus(u)}
                                className={`cursor-pointer text-xs font-semibold ${isLocked ? 'text-emerald-600' : 'text-rose-600'}`}
                              >
                                {isLocked ? (
                                  <>
                                    <UserCheck className="w-3.5 h-3.5 mr-2" /> Mở khoá tài khoản
                                  </>
                                ) : (
                                  <>
                                    <UserX className="w-3.5 h-3.5 mr-2" /> Khoá tài khoản
                                  </>
                                )}
                              </DropdownMenuItem>
                            </DropdownMenuGroup>

                            <DropdownMenuSeparator />

                            <DropdownMenuGroup>
                              <DropdownMenuLabel className="text-xs font-bold text-slate-400 uppercase">Đổi vai trò</DropdownMenuLabel>
                              
                              <DropdownMenuItem
                                onClick={() => handleChangeRole(u, 'student')}
                                className="cursor-pointer text-xs font-medium"
                              >
                                <UserIcon className="w-3.5 h-3.5 mr-2 text-slate-500" /> Học viên (Student)
                              </DropdownMenuItem>
                              
                              <DropdownMenuItem
                                onClick={() => handleChangeRole(u, 'content_manager')}
                                className="cursor-pointer text-xs font-medium"
                              >
                                <ShieldCheck className="w-3.5 h-3.5 mr-2 text-amber-600" /> Biên tập viên (CM)
                              </DropdownMenuItem>

                              <DropdownMenuItem
                                onClick={() => handleChangeRole(u, 'admin')}
                                className="cursor-pointer text-xs font-medium"
                              >
                                <Shield className="w-3.5 h-3.5 mr-2 text-indigo-600" /> Quản trị viên (Admin)
                              </DropdownMenuItem>
                            </DropdownMenuGroup>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination Footer */}
        {meta.totalPages > 1 && (
          <div className="px-5 py-3 bg-slate-50/50 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-slate-500 font-medium">
              Trang {meta.page} / {meta.totalPages} ({meta.total} người dùng)
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || loading}
                className="h-8 px-2.5 text-xs bg-white"
              >
                <ChevronLeft className="w-4 h-4 mr-1" /> Trước
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                disabled={page >= meta.totalPages || loading}
                className="h-8 px-2.5 text-xs bg-white"
              >
                Sau <ChevronRight className="w-4 h-4 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

