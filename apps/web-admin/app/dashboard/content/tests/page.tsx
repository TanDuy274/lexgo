import { Suspense } from "react";
import { TestsList } from "@/components/admin/tests/tests-list";
import { RowsSkeleton } from "@/components/lexgo/empty-state";

// Bộ lọc nằm trên URL (useSearchParams) nên cần Suspense khi prerender.
export default function TestsPage() {
  return (
    <Suspense fallback={<RowsSkeleton rows={6} />}>
      <TestsList />
    </Suspense>
  );
}
