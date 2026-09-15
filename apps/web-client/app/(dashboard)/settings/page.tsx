import { GoalSettingForm } from "@/components/onboarding/GoalSettingForm";

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-8 p-4 sm:p-6 lg:p-8">
      <div>
        <h1 className="font-display text-3xl font-bold">Cài đặt Mục tiêu</h1>
        <p className="text-muted-foreground mt-1">
          Cập nhật mục tiêu điểm số và ngày thi của bạn để hệ thống tự động điều chỉnh lộ trình học.
        </p>
      </div>

      <div className="rounded-xl border bg-card p-6 shadow-sm">
        <GoalSettingForm />
      </div>
    </div>
  );
}
