import Link from "next/link";
import { LogoWordmark } from "@/components/lexgo/logo";
import { VerifyEmailCard } from "@/components/auth/VerifyEmailCard";

/** Trang đích của link trong mail xác minh: /verify-email?token=... */
export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { token } = await searchParams;

  return (
    <div className="min-h-screen w-full bg-linear-to-br from-background via-background to-primary/10 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-6 flex justify-center">
          <LogoWordmark className="text-[40px]" />
        </Link>
        <div className="rounded-2xl border border-border/60 bg-card/80 backdrop-blur shadow-xl p-6">
          <VerifyEmailCard token={typeof token === "string" ? token : ""} />
        </div>
      </div>
    </div>
  );
}
