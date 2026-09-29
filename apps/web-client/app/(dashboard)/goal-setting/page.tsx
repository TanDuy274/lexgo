import { PageHeader } from "@/components/lexgo/page-header";
import { GoalSettingForm } from "@/components/onboarding/GoalSettingForm";

export default function GoalSettingPage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 p-4 sm:p-10">
      <PageHeader
        title="Mục tiêu thi"
        description="Lộ trình học được lập theo mục tiêu này."
      />
      <GoalSettingForm />
    </div>
  );
}
