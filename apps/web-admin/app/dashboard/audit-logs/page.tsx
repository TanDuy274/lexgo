import { Suspense } from "react";
import { AuditLogList } from "@/components/admin/audit/audit-log-list";

export default function AuditLogsPage() {
  // AuditLogList đọc ?actor= (useSearchParams) → cần Suspense
  return (
    <Suspense>
      <AuditLogList />
    </Suspense>
  );
}
