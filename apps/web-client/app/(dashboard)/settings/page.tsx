import { redirect } from "next/navigation";

/** Trang cài đặt cũ chỉ lặp lại form mục tiêu → dùng chung /goal-setting. */
export default function SettingsPage() {
  redirect("/goal-setting");
}
