import { Suspense } from "react";
import { ExamPool } from "@/components/admin/exam-pool/exam-pool";
import { RowsSkeleton } from "@/components/lexgo/empty-state";

// Tham số điền sẵn (part, count, testId…) nằm trên URL (useSearchParams) nên cần Suspense khi prerender.
export default function ExamPoolPage() {
  return (
    <Suspense fallback={<RowsSkeleton rows={8} />}>
      <ExamPool />
    </Suspense>
  );
}
