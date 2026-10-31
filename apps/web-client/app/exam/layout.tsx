import { RequireAuth } from "@/components/auth/RequireAuth";

// Làm bài / kết quả / lịch sử cần đăng nhập; danh sách đề và bài luyện thì khách vẫn xem được
export default function Layout({ children }: { children: React.ReactNode }) {
  return <RequireAuth>{children}</RequireAuth>;
}
