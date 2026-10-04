"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { fetchApi } from "@/lib/api";

type AiStatus = { api: boolean; worker: boolean; waiting?: number | null };

/**
 * Dải báo khi AI có sự cố (không hiện gì khi AI bình thường):
 * - ai-svc tắt: mọi nút AI chưa dùng được, phần soạn tay vẫn chạy;
 * - ai-consumer tắt: lô sinh câu / AI điền từ vựng / tạo audio nằm "chờ", gợi ý trực tiếp (AI viết giải thích…) vẫn chạy.
 * Hỏi lại mỗi phút để dải tự tắt khi AI chạy lại.
 */
export function AiStatusBanner() {
  const [status, setStatus] = useState<AiStatus | null>(null);

  useEffect(() => {
    let alive = true;
    const check = () =>
      fetchApi("/ai-svc/generate/status", { silent: true })
        .then((s: AiStatus) => alive && setStatus(s))
        .catch(() => alive && setStatus({ api: false, worker: false }));
    check();
    const t = setInterval(check, 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  if (!status || (status.api && status.worker)) return null;
  return (
    <div
      role="status"
      className="flex items-start gap-2 border-b border-warning/40 bg-warning/10 px-6 py-2 text-sm md:px-8"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
      {!status.api ? (
        <span>
          <b>Dịch vụ AI đang tạm dừng.</b> Các nút AI (sinh câu, gợi ý, AI điền, tạo audio) chưa dùng được; soạn tay, tải
          audio / ảnh, duyệt, ráp đề vẫn bình thường.
        </span>
      ) : (
        <span>
          <b>Bộ xử lý AI đang dừng.</b> Lô sinh câu, AI điền từ vựng và tạo audio sẽ nằm chờ
          {status.waiting ? ` (${status.waiting} việc đang đợi)` : ""} tới khi chạy lại; gợi ý trực tiếp trong trình soạn
          (AI viết giải thích, gắn nhãn…) vẫn dùng được.
        </span>
      )}
    </div>
  );
}
