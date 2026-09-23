import { GoalSettingForm } from "@/components/onboarding/GoalSettingForm";

export default function GoalSettingPage() {
  return (
    <div className="flex flex-col items-center justify-center p-4 sm:p-6 lg:p-8 w-full">
      <div className="w-full max-w-4xl">
        <GoalSettingForm />
      </div>
    </div>
  );
}
