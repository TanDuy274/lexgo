"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useAuth } from "@/lib/auth";
import { clearDraft, DRAFT_EVENT, findDraft, type DraftSummary } from "@/lib/exam-draft";

function subscribe(onChange: () => void) {
  // storage: tab khác ghi / xoá nháp; focus + pageshow: quay lại từ trang làm bài (bfcache) thì đọc lại
  const events = ["storage", "focus", "pageshow", DRAFT_EVENT];
  events.forEach((e) => window.addEventListener(e, onChange));
  return () => events.forEach((e) => window.removeEventListener(e, onChange));
}

/** Bài làm dở của một đề (nếu có) để card hiện tiến độ; `discard` xoá nháp */
export function useExamDraft(testId: string) {
  const { user } = useAuth();
  const userId = user?.id;
  // Snapshot là chuỗi JSON để React so sánh ổn định (đối tượng mới mỗi lần sẽ gây render lặp)
  const snapshot = useSyncExternalStore(
    subscribe,
    () => (userId ? JSON.stringify(findDraft(userId, testId)) : "null"),
    () => "null",
  );
  const draft = useMemo(() => JSON.parse(snapshot) as DraftSummary | null, [snapshot]);
  const discard = useCallback(() => draft && clearDraft(draft.key), [draft]);
  return { draft, discard };
}
