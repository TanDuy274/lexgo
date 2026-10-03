"use client";

import { Suspense, use } from "react";
import { DictationSession } from "@/components/dictation/DictationSession";

/** Nghe chép một Part của đề: /practice/dictation/<testId>?part=1&mode=chep|check|full */
export default function DictationPage({ params }: { params: Promise<{ testId: string }> }) {
  const { testId } = use(params);
  // DictationSession đọc ?part= / ?mode= (useSearchParams) nên cần Suspense
  return (
    <Suspense>
      <DictationSession testId={testId} />
    </Suspense>
  );
}
