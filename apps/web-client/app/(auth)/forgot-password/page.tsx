import Link from "next/link";
import { LogoWordmark } from "@/components/lexgo/logo";
import { ForgotPasswordCard } from "@/components/auth/ForgotPasswordCard";

/** Quên mật khẩu: nhập email để nhận link đặt lại */
export default function ForgotPasswordPage() {
  return (
    <div className="min-h-screen w-full bg-linear-to-br from-background via-background to-primary/10 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-6 flex justify-center">
          <LogoWordmark className="text-[40px]" />
        </Link>
        <div className="rounded-2xl border border-border/60 bg-card/80 backdrop-blur shadow-xl p-6">
          <ForgotPasswordCard />
        </div>
      </div>
    </div>
  );
}
