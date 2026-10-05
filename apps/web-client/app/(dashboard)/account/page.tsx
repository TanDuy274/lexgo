import { PageHeader } from "@/components/lexgo/page-header";
import { AccountSettings } from "@/components/account/AccountSettings";

export default function AccountPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-4 sm:p-10">
      <PageHeader title="Tài khoản" description="Hồ sơ và bảo mật tài khoản của bạn." />
      <AccountSettings />
    </div>
  );
}
