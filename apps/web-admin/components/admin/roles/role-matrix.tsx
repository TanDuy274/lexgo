"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Info, KeyRound, Lock, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { fetchApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ADMIN_ONLY_PERMISSIONS, PERMISSION_GROUPS, permissionGroup } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/lexgo/empty-state";

/** user-svc GET /roles */
type Matrix = {
  permissions: { code: string; description: string | null }[];
  roles: { id: number; name: string; permissions: string[]; editable: boolean }[];
};

const ROLE_LABEL: Record<string, string> = {
  admin: "Quản trị viên",
  content_manager: "Biên tập nội dung",
  student: "Học viên",
};

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Ma trận vai trò–quyền (RBAC). Cột admin cố định; quyền role.manage chỉ admin giữ.
 * Lưu = PUT /user-svc/roles/:id/permissions cho từng vai trò có thay đổi (gateway ghi Nhật ký quản trị).
 */
export function RoleMatrix() {
  const [data, setData] = useState<Matrix | null>(null);
  const [failed, setFailed] = useState(false);
  /** Quyền đang chỉnh của từng vai trò (role id → mã quyền) */
  const [draft, setDraft] = useState<Record<number, string[]>>({});
  const [saving, setSaving] = useState(false);
  /** Tăng để tải lại ma trận (sau khi lưu / bấm Thử lại) */
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    fetchApi("/user-svc/roles", { silent: true })
      .then((m: Matrix) => {
        if (!alive) return;
        setData(m);
        setDraft(Object.fromEntries(m.roles.map((r) => [r.id, r.permissions])));
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [version]);

  const load = () => {
    setFailed(false);
    setVersion((v) => v + 1);
  };

  const dirtyRoles = useMemo(
    () => (data ? data.roles.filter((r) => r.editable && !sameSet(draft[r.id] ?? [], r.permissions)) : []),
    [data, draft],
  );

  /** Quyền theo nhóm, giữ thứ tự nhóm của PERMISSION_GROUPS, nhóm lạ xếp cuối */
  const grouped = useMemo(() => {
    if (!data) return [];
    const order = PERMISSION_GROUPS.map(([p]) => p);
    const byGroup = new Map<string, Matrix["permissions"]>();
    for (const p of data.permissions) {
      const g = permissionGroup(p.code);
      byGroup.set(g, [...(byGroup.get(g) ?? []), p]);
    }
    return [...byGroup.entries()]
      .sort(([a], [b]) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
      .map(([g, items]) => ({ label: PERMISSION_GROUPS.find(([p]) => p === g)?.[1] ?? g, items }));
  }, [data]);

  const toggle = (roleId: number, code: string, on: boolean) =>
    setDraft((d) => {
      const cur = d[roleId] ?? [];
      return { ...d, [roleId]: on ? [...new Set([...cur, code])] : cur.filter((c) => c !== code) };
    });

  const reset = () => data && setDraft(Object.fromEntries(data.roles.map((r) => [r.id, r.permissions])));

  const save = async () => {
    setSaving(true);
    let ok = 0;
    for (const role of dirtyRoles) {
      try {
        await fetchApi(`/user-svc/roles/${role.id}/permissions`, {
          method: "PUT",
          body: JSON.stringify({ permissions: draft[role.id] ?? [] }),
        });
        ok++;
      } catch {
        // fetchApi đã báo lỗi
      }
    }
    setSaving(false);
    if (ok) toast.success(`Đã lưu quyền của ${ok} vai trò. Người dùng nhận quyền mới trong tối đa 15 phút.`);
    load();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-bold">Phân quyền</h1>
        <p className="text-sm text-muted-foreground">
          Vai trò nào được làm gì trong hệ thống. Mỗi tài khoản có một vai trò (đổi ở trang{" "}
          <Link href="/dashboard/users" className="text-primary hover:underline">
            Người dùng
          </Link>
          ); mọi dịch vụ đều kiểm quyền ở backend, menu và nút trên trang này chỉ ẩn bớt cho gọn.
        </p>
      </div>

      <div className="flex items-start gap-2 rounded-xl border bg-card px-4 py-2.5 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>
          Quyền được chép vào phiên đăng nhập, nên thay đổi có hiệu lực khi phiên được làm mới (tối đa 15 phút) hoặc khi
          người dùng đăng nhập lại. Cột Quản trị viên cố định; quyền sửa phân quyền chỉ dành cho quản trị viên.
        </span>
      </div>

      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
        {failed ? (
          <div className="p-6">
            <EmptyState
              icon={KeyRound}
              message="Không tải được ma trận phân quyền."
              action={
                <Button variant="outline" size="sm" onClick={load}>
                  Thử lại
                </Button>
              }
            />
          </div>
        ) : !data ? (
          <div className="flex flex-col gap-2 p-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        ) : (
          // Bảng tự cuộn trong khung: hàng tiêu đề neo trên, cột "Quyền" neo trái. Ô neo dùng nền đặc
          // (bg-muted / bg-card) và viền bằng box-shadow, vì viền của ô sticky mất khi cuộn.
          <div className="max-h-[70vh] overflow-auto">
            <table className="w-full min-w-[720px] table-fixed text-sm">
              <thead>
                <tr className="h-10 text-left text-xs font-semibold text-muted-foreground">
                  <th className="sticky top-0 left-0 z-30 bg-muted px-4 shadow-[inset_-1px_-1px_0_var(--border)]">Quyền</th>
                  {data.roles.map((r) => (
                    <th key={r.id} className="sticky top-0 z-20 w-40 bg-muted px-2 shadow-[inset_0_-1px_0_var(--border)]">
                      {/* Ổ khóa đặt tuyệt đối để tên vai trò vẫn căn đúng giữa cột, thẳng hàng với ô tick */}
                      <span className="relative mx-auto block w-fit">
                        {!r.editable && (
                          <Lock className="absolute top-1/2 -left-4 size-3 -translate-y-1/2" aria-label="Cố định" />
                        )}
                        {ROLE_LABEL[r.name] ?? r.name}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grouped.map((g) => (
                  <Fragment key={g.label}>
                    <tr className="border-b bg-muted/30">
                      <td colSpan={data.roles.length + 1} className="px-4 py-1.5 text-xs font-semibold text-muted-foreground">
                        {/* Tên nhóm cũng giữ ở mép trái khi cuộn ngang */}
                        <span className="sticky left-4">{g.label}</span>
                      </td>
                    </tr>
                    {g.items.map((p) => (
                      <tr key={p.code} className="group border-b last:border-0 hover:bg-muted/30">
                        <td className="sticky left-0 z-10 bg-card px-4 py-2 shadow-[inset_-1px_0_0_var(--border)] group-hover:bg-[color-mix(in_oklch,var(--card),var(--muted)_30%)]">
                          <div>{p.description ?? p.code}</div>
                          <div className="font-mono text-[11px] text-muted-foreground">{p.code}</div>
                        </td>
                        {data.roles.map((r) => {
                          const locked = !r.editable || ADMIN_ONLY_PERMISSIONS.includes(p.code);
                          const checked = (r.editable ? draft[r.id] : r.permissions)?.includes(p.code) ?? false;
                          const changed = r.editable && checked !== r.permissions.includes(p.code);
                          return (
                            <td key={r.id} className={cn("px-2 py-2", changed && "bg-warning/15")}>
                              <div className="flex justify-center">
                                <Checkbox
                                  aria-label={`${ROLE_LABEL[r.name] ?? r.name}: ${p.description ?? p.code}`}
                                  checked={checked}
                                  disabled={locked || saving}
                                  onCheckedChange={(c) => toggle(r.id, p.code, !!c)}
                                />
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {dirtyRoles.length > 0 && (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-2 rounded-xl border bg-card px-4 py-2.5 shadow-sm">
          <span className="text-sm">
            Có thay đổi chưa lưu: <b>{dirtyRoles.map((r) => ROLE_LABEL[r.name] ?? r.name).join(", ")}</b>
          </span>
          <span className="ml-auto flex gap-2">
            <Button variant="ghost" size="sm" disabled={saving} onClick={reset}>
              <RotateCcw /> Hoàn tác
            </Button>
            <Button size="sm" disabled={saving} onClick={save}>
              <Save /> {saving ? "Đang lưu…" : "Lưu thay đổi"}
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}
