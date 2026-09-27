import { Suspense } from "react";
import { QuestionBank } from "@/components/admin/bank/question-bank";
import { RowsSkeleton } from "@/components/lexgo/empty-state";

// Bộ lọc của Ngân hàng nằm trên URL (useSearchParams) nên cần Suspense khi prerender.
export default function QuestionBankPage() {
  return (
    <Suspense fallback={<RowsSkeleton rows={8} />}>
      <QuestionBank />
    </Suspense>
  );
}
