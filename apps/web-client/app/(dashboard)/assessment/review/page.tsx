"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, CheckCircle2, XCircle, ArrowLeft } from "lucide-react";

export default function ReviewTestPage() {
  return (
    <Suspense>
      <ReviewTestContent />
    </Suspense>
  );
}

function ReviewTestContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const jobId = searchParams.get("job_id");

  const [loading, setLoading] = useState(true);
  const [questions, setQuestions] = useState<any[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState(0);

  useEffect(() => {
    if (!jobId) {
      setLoading(false);
      return;
    }

    let intervalId: any;
    const checkJobStatus = async () => {
      try {
        const res = await apiFetch(`/api/ai-svc/generate/job/${jobId}`);
        if (res.ok) {
          const data = await res.json();
          if (data.status === "done") {
            clearInterval(intervalId);
            const questionIds = data.created_question_ids || [];
            if (questionIds.length > 0) {
              const testRes = await apiFetch(
                "/api/content-svc/tests/generate-from-questions",
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ questionIds }),
                },
              );
              if (testRes.ok) {
                const testData = await testRes.json();
                router.replace(
                  `/exam/${testData.testId}?mode=practice&scope=targeted`,
                );
              } else {
                alert("Tạo bài thi thất bại.");
                setLoading(false);
              }
            } else {
              alert("AI không tạo được câu hỏi nào.");
              setLoading(false);
            }
          } else if (data.status === "failed") {
            clearInterval(intervalId);
            alert("Tạo bài ôn tập thất bại.");
            setLoading(false);
          }
        }
      } catch (err) {
        console.error(err);
      }
    };

    intervalId = setInterval(checkJobStatus, 2000);
    return () => clearInterval(intervalId);
  }, [jobId]);

  if (!jobId) {
    return (
      <div className="flex h-[60vh] flex-col items-center justify-center space-y-4">
        <p className="text-muted-foreground">Không tìm thấy bài ôn tập.</p>
        <Button render={<Link href="/assessment" />} nativeButton={false}>
          Quay lại Đánh giá
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-[80vh] flex-col items-center justify-center space-y-4 text-center">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
      <p className="text-muted-foreground">Đang chuẩn bị bài ôn tập từ AI...</p>
    </div>
  );
}
