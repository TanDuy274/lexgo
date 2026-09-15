import type { Metadata } from "next";
import FullTestList from "./FullTestList";

export const metadata: Metadata = {
  title: "Ngân hàng đề TOEIC — Lexgo",
  description:
    "Chọn đề thi TOEIC và luyện tập theo chế độ thi thật hoặc luyện tập từng part.",
};

export default function PracticeFullTestPage() {
  return <FullTestList />;
}
