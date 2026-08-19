import { GoalSettingForm } from "@/components/onboarding/GoalSettingForm";

export default function GoalSettingPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-extrabold text-gray-900 tracking-tight">
            Set Your TOEIC Goal 🚀
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Tell us what you want to achieve, and our AI will build your
            personalized path.
          </p>
        </div>
        <GoalSettingForm />
      </div>
    </div>
  );
}
