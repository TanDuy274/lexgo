"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { AppShell } from "@/components/app-shell";

export default function TargetedPracticePage() {
  return (
    <Suspense>
      <TargetedPracticeContent />
    </Suspense>
  );
}

function TargetedPracticeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function generateTest() {
      const topicIdStr = searchParams.get("id");
      const topicType = searchParams.get("type"); // "grammar" | "vocab" | "part" | "format" | "speakers"
      const topicName = searchParams.get("name");
      const partCode = searchParams.get("part") ?? undefined; // P1–P4: giới hạn dạng câu Listening trong 1 Part

      if (!topicIdStr || !topicType) {
        setError("Thiếu thông tin chủ đề để tạo bài luyện tập.");
        return;
      }

      const topicId = parseInt(topicIdStr, 10);
      const limit = parseInt(searchParams.get("n") ?? "", 10) || 20;
      const difficulty = searchParams.get("difficulty") ?? undefined;

      try {
        const res = await apiFetch("/api/content-svc/tests/generate-targeted", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            topicId,
            topicType,
            topicName,
            partCode,
            limit,
            difficulty, // content-svc chưa hỗ trợ thì bỏ qua (whitelist)
          }),
        });

        if (res.ok) {
          const data = await res.json();
          // Navigate to the exam view with the generated testId; giữ mã gợi ý AI Coach (rec) để khi nộp bài
          // practice-svc ghi gợi ý là đã làm xong (FR-20)
          const rec = searchParams.get("rec");
          router.replace(
            `/exam/${data.testId}?mode=practice&scope=targeted${rec ? `&rec=${encodeURIComponent(rec)}` : ""}`,
          );
        } else {
          const errData = await res.json();
          setError(errData.message || "Không thể tạo bài luyện tập lúc này.");
        }
      } catch (err) {
        console.error("Failed to generate targeted test:", err);
        setError("Đã xảy ra lỗi khi tạo bài luyện tập.");
      }
    }

    generateTest();
  }, [searchParams, router]);

  return (
    <AppShell>
      <div className="flex h-[80vh] flex-col items-center justify-center gap-4">
        {error ? (
          <div className="text-center">
            <p className="text-destructive mb-4">{error}</p>
            <button
              onClick={() => router.back()}
              className="text-primary hover:underline"
            >
              Quay lại
            </button>
          </div>
        ) : (
          <>
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <p className="text-muted-foreground animate-pulse">
              Đang tạo bài tập cá nhân hóa cho bạn...
            </p>
          </>
        )}
      </div>
    </AppShell>
  );
}
