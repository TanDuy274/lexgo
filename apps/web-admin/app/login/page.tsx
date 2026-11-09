"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { fetchApi } from "@/lib/api";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LogoWordmark } from "@/components/lexgo/logo";

export default function LoginPage() {
  const router = useRouter();
  const [formData, setFormData] = useState({
    usernameOrEmail: "",
    password: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      await fetchApi("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          ...formData,
          portal: "admin",
        }),
      });

      // Redirect to dashboard upon successful login
      router.push("/dashboard");
    } catch (err) {
      setError((err instanceof Error && err.message) || "Đăng nhập thất bại, vui lòng kiểm tra lại thông tin.");
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  useEffect(() => {
    const attemptAutoRefresh = async () => {
      try {
        const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost';
        let refreshUrl = `${API_URL}/auth/refresh`;
        if (!refreshUrl.includes('/api/auth/refresh')) {
          if (refreshUrl.startsWith('http')) {
            const urlObj = new URL(refreshUrl);
            urlObj.pathname = '/api/auth/refresh';
            refreshUrl = urlObj.toString();
          } else {
            refreshUrl = '/api/auth/refresh';
          }
        }

        const res = await fetch(refreshUrl, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        });

        // Cookie dùng chung với web-client: phiên đang có có thể là của học viên → ở lại trang đăng nhập
        const user = res.ok ? (await res.json())?.user : null;
        // Vào cổng quản trị theo quyền admin.portal (refresh luôn trả token mới có claim permissions)
        if (Array.isArray(user?.permissions) && user.permissions.includes('admin.portal')) {
          router.push('/dashboard');
        }
      } catch {
        // Silently fail and show login form
      }
    };
    attemptAutoRefresh();
  }, [router]);

  return (
    // Cùng khung với trang đăng nhập web-client: nền sáng pha primary, logo chữ, card shadcn
    <div className="min-h-screen w-full bg-linear-to-br from-background via-background to-primary/10 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-end justify-center gap-2.5">
          <LogoWordmark className="text-[40px]" />
          <span className="mb-1.5 rounded-md bg-primary px-1.5 py-0.5 text-xs font-semibold text-primary-foreground">
            Quản trị
          </span>
        </div>

        <div className="rounded-2xl border border-border/60 bg-card/80 backdrop-blur shadow-xl p-6">
          <div className="mb-6">
            <h1 className="font-display text-xl font-bold">Đăng nhập trang quản trị</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Dành cho tài khoản quản trị viên và biên tập nội dung.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="usernameOrEmail">Username hoặc Email</Label>
              <Input
                id="usernameOrEmail"
                name="usernameOrEmail"
                autoComplete="username"
                required
                value={formData.usernameOrEmail}
                onChange={handleChange}
                placeholder="admin hoặc admin@lexgo.vn"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Mật khẩu</Label>
                {/* Trang quên mật khẩu nằm ở web học viên (cùng host, ngoài basePath /admin) nên dùng <a> thường */}
                <a
                  href="/forgot-password"
                  className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                >
                  Quên mật khẩu?
                </a>
              </div>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={formData.password}
                onChange={handleChange}
                placeholder="••••••••"
              />
            </div>

            <Button type="submit" className="w-full" disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Đăng nhập
            </Button>
          </form>
        </div>

        <p className="mt-4 text-center text-xs text-muted-foreground">
          &copy; {new Date().getFullYear()} Lexgo. Chỉ dành cho nhân sự quản trị.
        </p>
      </div>
    </div>
  );
}
