import { redirect } from "next/navigation";

/**
 * Trang đánh giá cũ đọc số liệu accuracy của practice-svc, lệch với mô hình năng lực mới (/me/*).
 * Điểm mạnh / điểm yếu giờ nằm ở trang Năng lực.
 */
export default function AssessmentPage() {
  redirect("/analytics");
}
