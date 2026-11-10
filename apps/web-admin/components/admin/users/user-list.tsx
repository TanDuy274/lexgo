"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  MoreHorizontal,
  ScrollText,
  Search,
  Shield,
  ShieldCheck,
  User as UserIcon,
  UserCheck,
  UserX,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { fetchApi } from "@/lib/api";
import { useCurrentUser } from "@/lib/current-user";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/lexgo/empty-state";
import { FilterMenu } from "@/components/admin/filter-menu";
import { StatItem } from "@/components/admin/stat-item";
import { AdminPagination } from "@/components/admin/content/shared/admin-pagination";
import { ConfirmModal } from "@/components/admin/content/shared/confirm-modal";

type Role = "student" | "content_manager" | "admin";
type Status = "active" | "locked" | "pending_verify";

interface UserItem {
  id: string;
  username: string;
  name: string;
  email: string;
  role: string;
  status: Status | string;
  createdAt: string;
}

type UserPage = { data: UserItem[]; meta: { total: number; page: number; totalPages: number } };

/** GET /users/admin/stats (dùng chung với trang Tổng quan) */
type UserStats = {
  total: number;
  active: number;
  locked: number;
  newUsers: number;
  days: number;
  byRole: { role: string; users: number }[];
};

const ROLES: Record<Role, { label: string; icon: typeof UserIcon; desc: string }> = {
  student: { label: "Học viên", icon: UserIcon, desc: "chỉ dùng trang học viên" },
  content_manager: {
    label: "Biên tập viên",
    icon: ShieldCheck,
    desc: "vào trang quản trị để soạn, duyệt nội dung và đề thi",
  },
  admin: {
    label: "Quản trị viên",
    icon: Shield,
    desc: "toàn quyền trang quản trị: người dùng, nội dung, nhật ký quản trị",
  },
};
const ROLE_OPTIONS = (Object.keys(ROLES) as Role[]).map((r) => [r, ROLES[r].label] as [string, string]);
const roleOf = (r: string): Role => (r === "admin" || r === "content_manager" ? r : "student");

const STATUS: Record<Status, { label: string; dot: string }> = {
  active: { label: "Hoạt động", dot: "bg-success" },
  pending_verify: { label: "Chưa xác minh email", dot: "bg-warning" },
  locked: { label: "Đã khoá", dot: "bg-destructive" },
};
const statusOf = (s: string): Status => (s === "locked" || s === "banned" ? "locked" : s === "pending_verify" ? "pending_verify" : "active");

/** Tên Việt: lấy đệm + tên ("Nguyễn Thị Lan" → TL), giống trang học viên */
const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .map((s) => s[0])
    .filter(Boolean)
    .slice(-2)
    .join("")
    .toUpperCase();

/** Thao tác cần xác nhận trước khi gọi API */
type Pending =
  | { kind: "lock"; user: UserItem }
  | { kind: "role"; user: UserItem; role: Role };

export function UserList() {
  const me = useCurrentUser();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const [res, setRes] = useState<{ key: string; page?: UserPage; error?: string } | null>(null);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [reload, setReload] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  // Gõ tìm: chờ 300 ms rồi mới gọi API
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const params = new URLSearchParams({ page: String(page), limit: "20" });
  if (search) params.set("search", search);
  if (role) params.set("role", role);
  const key = params.toString();

  useEffect(() => {
    let alive = true;
    fetchApi(`/user-svc/users?${key}`, { silent: true })
      .then((p: UserPage) => alive && setRes({ key, page: p }))
      .catch((e: Error) => alive && setRes({ key, error: e.message }));
    return () => {
      alive = false;
    };
  }, [key, reload]);

  useEffect(() => {
    fetchApi("/user-svc/users/admin/stats?days=14", { silent: true })
      .then(setStats)
      .catch(() => setStats(null));
  }, [reload]);

  const loading = res?.key !== key;
  const data = res?.page;
  const filterOn = !!(search || role);
  const roleCount = (r: Role) => stats?.byRole.find((b) => b.role === r)?.users;
  const pickRole = (r: string | null) => {
    setRole(r ?? "");
    setPage(1);
  };
  const clearFilters = () => {
    setSearchInput("");
    setSearch("");
    setRole("");
    setPage(1);
  };

  const run = useCallback(async (user: UserItem, call: () => Promise<unknown>, done: string) => {
    setBusyId(user.id);
    try {
      await call();
      toast.success(done);
      setReload((n) => n + 1);
    } catch {
      // fetchApi đã báo lỗi
    } finally {
      setBusyId(null);
    }
  }, []);

  const setStatus = (user: UserItem, status: "active" | "locked") =>
    run(
      user,
      () =>
        fetchApi(`/user-svc/users/admin/${user.id}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status }),
        }),
      status === "locked" ? `Đã khoá tài khoản ${user.name}.` : `Đã mở khoá tài khoản ${user.name}.`,
    );

  const setUserRole = (user: UserItem, next: Role) =>
    run(
      user,
      () =>
        fetchApi(`/user-svc/users/admin/${user.id}/role`, {
          method: "PATCH",
          body: JSON.stringify({ role: next }),
        }),
      `${user.name} giờ là ${ROLES[next].label}.`,
    );

  /** Nội dung hộp xác nhận: nói rõ hậu quả */
  const confirm = (() => {
    if (!pending) return null;
    const { user } = pending;
    if (pending.kind === "lock") {
      return {
        title: `Khoá tài khoản ${user.name}?`,
        description:
          "Người này không đăng nhập được nữa, phiên đang mở hết hạn trong tối đa 15 phút. Bài làm và dữ liệu học vẫn giữ nguyên; mở khoá lại bất cứ lúc nào.",
        confirmText: "Khoá tài khoản",
        variant: "destructive" as const,
        onConfirm: () => setStatus(user, "locked"),
      };
    }
    const from = ROLES[roleOf(user.role)].label;
    const to = ROLES[pending.role];
    const demote = pending.role === "student";
    return {
      title: demote ? `Hạ ${user.name} về Học viên?` : `Cấp quyền ${to.label} cho ${user.name}?`,
      description: demote
        ? `${user.name} (đang là ${from}) sẽ mất quyền vào trang quản trị, có hiệu lực trong tối đa 15 phút. Nội dung người này đã soạn vẫn giữ nguyên.`
        : `${to.label}: ${to.desc}. Có hiệu lực trong tối đa 15 phút (khi phiên được làm mới). Thao tác được ghi vào Nhật ký quản trị.`,
      confirmText: demote ? "Hạ quyền" : "Cấp quyền",
      variant: demote ? ("destructive" as const) : ("default" as const),
      onConfirm: () => setUserRole(user, pending.role),
    };
  })();

  const pendingVerify = stats ? Math.max(0, stats.total - stats.active - stats.locked) : undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-bold">Người dùng</h1>
        <p className="text-sm text-muted-foreground">
          Tài khoản học viên và nhân sự quản trị: phân quyền, khoá tài khoản vi phạm. Mọi thay đổi được ghi vào Nhật ký quản trị.
        </p>
      </div>

      {/* Dải số liệu: bấm vai trò để lọc */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border bg-card px-4 py-2.5 text-sm">
        <StatItem value={stats?.total} label="tài khoản" />
        {(Object.keys(ROLES) as Role[]).map((r) => (
          <StatItem
            key={r}
            value={roleCount(r) ?? (stats ? 0 : undefined)}
            label={ROLES[r].label.toLowerCase()}
            active={role === r}
            onClick={() => pickRole(role === r ? null : r)}
          />
        ))}
        <span className="ml-auto flex flex-wrap items-center gap-x-6 gap-y-2">
          <StatItem value={pendingVerify} label="chưa xác minh email" warn />
          <StatItem value={stats?.locked} label="đã khoá" warn />
          <StatItem value={stats?.newUsers} label={`đăng ký mới ${stats?.days ?? 14} ngày qua`} />
        </span>
      </div>

      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <div className="relative w-72">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Tìm theo tên, username hoặc email…"
              className="h-8 pl-8"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <FilterMenu label="Vai trò" value={role} options={ROLE_OPTIONS} onChange={pickRole} />
          {filterOn && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X /> Xóa lọc
            </Button>
          )}
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
            {data ? `${data.meta.total.toLocaleString("vi-VN")} người dùng` : ""}
          </span>
        </div>

        {res?.error && !loading ? (
          <p className="px-4 py-6 text-sm text-destructive">Không tải được danh sách người dùng: {res.error}</p>
        ) : !data ? (
          <div className="flex flex-col gap-2 p-3">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : data.data.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Users}
              message={filterOn ? "Không có người dùng nào khớp bộ lọc." : "Chưa có tài khoản nào."}
            />
          </div>
        ) : (
          <Table className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
            <TableHeader>
              <TableRow>
                <TableHead>Người dùng</TableHead>
                <TableHead>Email</TableHead>
                <TableHead className="w-40">Vai trò</TableHead>
                <TableHead className="w-44">Trạng thái</TableHead>
                <TableHead className="w-32">Ngày tham gia</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.data.map((u) => (
                <UserRow
                  key={u.id}
                  user={u}
                  self={me?.sub === u.id}
                  canManage={can(me, "user.manage")}
                  meIsAdmin={!!me?.roles.includes("admin")}
                  busy={busyId === u.id}
                  onLock={() => setPending({ kind: "lock", user: u })}
                  onUnlock={() => setStatus(u, "active")}
                  onRole={(r) => setPending({ kind: "role", user: u, role: r })}
                />
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      {data && <AdminPagination page={page} totalPages={data.meta.totalPages} onPageChange={setPage} />}

      {confirm && (
        <ConfirmModal
          open
          onOpenChange={(o) => !o && setPending(null)}
          title={confirm.title}
          description={confirm.description}
          confirmText={confirm.confirmText}
          variant={confirm.variant}
          onConfirm={confirm.onConfirm}
        />
      )}
    </div>
  );
}

function UserRow({
  user,
  self,
  busy,
  onLock,
  onUnlock,
  onRole,
  canManage,
  meIsAdmin,
}: {
  user: UserItem;
  self: boolean;
  /** Quyền user.manage (khóa, đổi vai trò) */
  canManage: boolean;
  /** Chỉ admin đụng được tài khoản admin / gán vai trò admin (backend cũng chặn) */
  meIsAdmin: boolean;
  busy: boolean;
  onLock: () => void;
  onUnlock: () => void;
  onRole: (r: Role) => void;
}) {
  const router = useRouter();
  const role = roleOf(user.role);
  const status = statusOf(user.status);
  const RoleIcon = ROLES[role].icon;
  const staff = role !== "student";

  return (
    <TableRow className={cn(busy && "opacity-60")}>
      <TableCell>
        <div className="flex items-center gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">
            {initialsOf(user.name || user.username)}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-semibold">
              <span className="truncate">{user.name}</span>
              {self && <span className="rounded bg-primary/10 px-1.5 text-[11px] font-semibold text-primary">Bạn</span>}
            </div>
            <div className="text-xs text-muted-foreground">@{user.username}</div>
          </div>
        </div>
      </TableCell>
      <TableCell className="text-sm text-muted-foreground">{user.email}</TableCell>
      <TableCell className="text-sm">
        <span className={cn("inline-flex items-center gap-1.5", staff && "font-semibold")}>
          <RoleIcon className={cn("size-3.5", staff ? "text-primary" : "text-muted-foreground")} />
          {ROLES[role].label}
        </span>
      </TableCell>
      <TableCell>
        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap">
          <span className={cn("size-2 shrink-0 rounded-full", STATUS[status].dot)} />
          {STATUS[status].label}
        </span>
      </TableCell>
      <TableCell className="text-xs text-muted-foreground tabular-nums">
        {user.createdAt ? new Date(user.createdAt).toLocaleDateString("vi-VN") : "—"}
      </TableCell>
      <TableCell className="text-right">
        {self || !canManage || (role === "admin" && !meIsAdmin) ? null : (
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={busy}
              render={<Button variant="ghost" size="icon-sm" aria-label={`Thao tác với ${user.name}`} />}
            >
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuGroup>
                {status === "locked" ? (
                  <DropdownMenuItem onClick={onUnlock}>
                    <UserCheck /> Mở khoá tài khoản
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem variant="destructive" onClick={onLock}>
                    <UserX /> Khoá tài khoản
                  </DropdownMenuItem>
                )}
                {staff && (
                  <DropdownMenuItem
                    onClick={() => router.push(`/dashboard/audit-logs?actor=${encodeURIComponent(user.username)}`)}
                  >
                    <ScrollText /> Xem thao tác quản trị
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Đổi vai trò</DropdownMenuLabel>
                {(Object.keys(ROLES) as Role[])
                  .filter((r) => r !== role && (r !== "admin" || meIsAdmin))
                  .map((r) => {
                    const Icon = ROLES[r].icon;
                    return (
                      <DropdownMenuItem key={r} onClick={() => onRole(r)}>
                        <Icon /> {ROLES[r].label}
                      </DropdownMenuItem>
                    );
                  })}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </TableCell>
    </TableRow>
  );
}
