"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { CraneIcon } from "@/components/lexgo/crane-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { LogoWordmark } from "@/components/lexgo/logo";
import { ResendVerification } from "@/components/auth/ResendVerification";
import { GoogleSignIn, GOOGLE_ERRORS } from "@/components/auth/GoogleSignIn";

const registerSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(3, "Username tối thiểu 3 ký tự")
      .max(30, "Username tối đa 30 ký tự")
      .regex(/^[a-zA-Z0-9_]+$/, "Chỉ dùng chữ, số và dấu gạch dưới"),
    email: z.string().trim().email("Email không hợp lệ").max(255),
    fullName: z.string().trim().min(1, "Vui lòng nhập họ tên").max(100),
    password: z.string().min(6, "Mật khẩu tối thiểu 6 ký tự").max(72),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Mật khẩu nhập lại không khớp",
    path: ["confirmPassword"],
  });

const loginSchema = z.object({
  usernameOrEmail: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập username hoặc email"),
  password: z.string().min(1, "Vui lòng nhập mật khẩu"),
});

/** Trang quay lại sau đăng nhập (RequireAuth gửi ?next=); chỉ nhận đường dẫn nội bộ để không thành open redirect */
function useNextPath() {
  const next = useSearchParams().get("next");
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

export default function AuthPage() {
  // useSearchParams cần Suspense khi trang được prerender
  return (
    <Suspense>
      <AuthContent />
    </Suspense>
  );
}

function AuthContent() {
  const router = useRouter();
  const { session } = useAuth();
  const nextPath = useNextPath();

  const [tab, setTab] = useState("login");

  useEffect(() => {
    if (session) router.replace(nextPath);
  }, [session, router, nextPath]);

  // Luồng Google lỗi thì gateway chuyển về /login?error=<mã>: báo một lần rồi bỏ mã khỏi URL (giữ next)
  const errorCode = useSearchParams().get("error");
  useEffect(() => {
    if (!errorCode) return;
    toast.error(GOOGLE_ERRORS[errorCode] ?? GOOGLE_ERRORS.google_failed, { id: "google-login" });
    router.replace(nextPath === "/" ? "/login" : `/login?next=${encodeURIComponent(nextPath)}`);
  }, [errorCode, nextPath, router]);

  return (
    <div className="min-h-screen w-full bg-linear-to-br from-background via-background to-primary/10 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <Link
          href="/"
          className="mb-6 flex justify-center"
        >
          <LogoWordmark className="text-[40px]" />
        </Link>

        <div className="rounded-2xl border border-border/60 bg-card/80 backdrop-blur shadow-xl p-6">
          <div className="mb-4 flex items-center gap-2 text-xs text-muted-foreground">
            <CraneIcon className="size-3.5 text-secondary" />
            Học thích ứng cùng AI Coach
          </div>

          <Tabs value={tab} onValueChange={setTab} className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="login">Đăng nhập</TabsTrigger>
              <TabsTrigger value="register">Đăng ký</TabsTrigger>
            </TabsList>
            <TabsContent value="login" className="mt-6">
              <LoginForm />
            </TabsContent>
            <TabsContent value="register" className="mt-6">
              <RegisterForm onRegistered={() => setTab("login")} />
            </TabsContent>
          </Tabs>

          <GoogleSignIn next={nextPath} />
        </div>

        <p className="mt-4 text-center text-xs text-muted-foreground">
          Bằng việc tiếp tục, bạn đồng ý với điều khoản sử dụng của Lexgo.
        </p>
      </div>
    </div>
  );
}

function LoginForm() {
  const router = useRouter();
  const nextPath = useNextPath();
  const { refreshAuth } = useAuth();
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // null = không cần; chuỗi = email điền sẵn cho ô gửi lại mail xác minh
  const [resendEmail, setResendEmail] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrors({});
    const form = new FormData(e.currentTarget);
    const values = {
      usernameOrEmail: String(form.get("usernameOrEmail") ?? ""),
      password: String(form.get("password") ?? ""),
    };
    const parsed = loginSchema.safeParse(values);
    if (!parsed.success) {
      const e: Record<string, string> = {};
      parsed.error.issues.forEach((i) => (e[i.path[0] as string] = i.message));
      setErrors(e);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          usernameOrEmail: parsed.data.usernameOrEmail,
          password: parsed.data.password,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        toast.error(data.message || "Sai thông tin đăng nhập");
        // 403 = tài khoản chưa xác minh email
        if (res.status === 403) {
          const typed = parsed.data.usernameOrEmail;
          setResendEmail(typed.includes("@") ? typed : "");
        }
        setLoading(false);
        return;
      }

      await refreshAuth();
      toast.success("Đăng nhập thành công");
      router.replace(nextPath);
    } catch (err) {
      toast.error("Có lỗi xảy ra, vui lòng thử lại");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="usernameOrEmail">Username hoặc Email</Label>
        <Input
          id="usernameOrEmail"
          name="usernameOrEmail"
          autoComplete="username"
          placeholder="johndoe hoặc john@email.com"
        />
        {errors.usernameOrEmail && (
          <p className="text-xs text-destructive">{errors.usernameOrEmail}</p>
        )}
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password-login">Mật khẩu</Label>
          <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground hover:underline">
            Quên mật khẩu?
          </Link>
        </div>
        <Input
          id="password-login"
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
        />
        {errors.password && (
          <p className="text-xs text-destructive">{errors.password}</p>
        )}
      </div>
      <Button type="submit" className="w-full" disabled={loading}>
        {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Đăng nhập
      </Button>
      {resendEmail !== null && (
        <ResendVerification
          initialEmail={resendEmail}
          hint="Tài khoản chưa xác minh email. Không thấy mail? Kiểm tra thư mục Spam hoặc gửi lại."
        />
      )}
    </form>
  );
}

function RegisterForm({ onRegistered }: { onRegistered: () => void }) {
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrors({});
    const form = new FormData(e.currentTarget);
    const values = {
      username: String(form.get("username") ?? ""),
      email: String(form.get("email") ?? ""),
      fullName: String(form.get("fullName") ?? ""),
      password: String(form.get("password") ?? ""),
      confirmPassword: String(form.get("confirmPassword") ?? ""),
    };
    const parsed = registerSchema.safeParse(values);
    if (!parsed.success) {
      const e: Record<string, string> = {};
      parsed.error.issues.forEach((i) => (e[i.path[0] as string] = i.message));
      setErrors(e);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: parsed.data.username,
          email: parsed.data.email,
          fullName: parsed.data.fullName,
          password: parsed.data.password,
          confirmPassword: parsed.data.confirmPassword,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        toast.error(data.message || "Đăng ký thất bại");
        setLoading(false);
        return;
      }

      toast.success(
        data.message || "Vui lòng kiểm tra email để xác minh tài khoản",
      );
      onRegistered();
    } catch (err) {
      toast.error("Có lỗi xảy ra, vui lòng thử lại");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="username">Username</Label>
          <Input
            id="username"
            name="username"
            autoComplete="username"
            placeholder="johndoe"
          />
          {errors.username && (
            <p className="text-xs text-destructive">{errors.username}</p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fullName">Họ và tên</Label>
          <Input
            id="fullName"
            name="fullName"
            autoComplete="name"
            placeholder="Nguyễn Văn A"
          />
          {errors.fullName && (
            <p className="text-xs text-destructive">{errors.fullName}</p>
          )}
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="john@email.com"
        />
        {errors.email && (
          <p className="text-xs text-destructive">{errors.email}</p>
        )}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Mật khẩu</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="Tối thiểu 6 ký tự"
        />
        {errors.password && (
          <p className="text-xs text-destructive">{errors.password}</p>
        )}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirmPassword">Nhập lại mật khẩu</Label>
        <Input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          placeholder="Nhập lại mật khẩu"
        />
        {errors.confirmPassword && (
          <p className="text-xs text-destructive">{errors.confirmPassword}</p>
        )}
      </div>
      <Button type="submit" className="w-full" disabled={loading}>
        {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Tạo tài khoản
      </Button>
    </form>
  );
}
