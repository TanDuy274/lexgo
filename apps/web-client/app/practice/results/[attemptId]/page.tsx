"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle, Loader2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AttemptReportBlock } from "@/components/analytics/attempt-report";
import { PathProgressBlock } from "@/components/analytics/path-progress";
import { cn } from "@/lib/utils";

type AttemptDetail = {
  attempt: { id: string; testId: string; scope?: string | null; mode?: string };
  scores?: { listening?: number; reading?: number; total?: number };
  answers?: { questionId: string; isCorrect?: boolean }[];
};
type TestInfo = {
  title: string;
  type: string;
  questions: { id: string; orderNo: number }[];
};

export default function ResultPage() {
  const params = useParams();
  const router = useRouter();
  const attemptId = params.attemptId as string;

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AttemptDetail | null>(null);
  const [test, setTest] = useState<TestInfo | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!attemptId) return;
    (async () => {
      try {
        const res = await apiFetch(`/api/practice-svc/attempts/${attemptId}`);
        if (!res.ok) throw new Error("Không thể tải kết quả");
        const json = (await res.json()) as AttemptDetail;
        setData(json);
        // Loại đề (Full test mới có điểm quy đổi) + số câu trong đề cho phần phân tích
        const testRes = await apiFetch(
          `/api/content-svc/tests/${json.attempt.testId}`,
        ).catch(() => null);
        if (testRes?.ok) setTest((await testRes.json()) as TestInfo);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Đã có lỗi xảy ra");
      } finally {
        setLoading(false);
      }
    })();
  }, [attemptId]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center">
        <Loader2 className="size-8 animate-spin text-primary" />
        <p className="mt-4 text-muted-foreground">Đang tải điểm...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center">
        <p className="mb-4 text-destructive">{error}</p>
        <Button onClick={() => router.push("/practice/full-test")}>
          Quay lại danh sách đề thi
        </Button>
      </div>
    );
  }

  const scope = data.attempt.scope || "full";
  const review = (extra = "") =>
    `/exam/${data.attempt.testId}?mode=review&attemptId=${attemptId}&scope=${scope}${extra}`;
  const numbers = new Map(
    (test?.questions ?? []).map((q) => [q.id, q.orderNo]),
  );
  const answered = data.answers ?? [];
  const correct = answered.filter((a) => a.isCorrect).length;
  const total = test?.questions.length || answered.length;
  // Điểm quy đổi 10–990 chỉ có nghĩa với đề Full test làm đủ; đề luyện / mini hiện số câu đúng
  const isFull = test?.type === "full_test" && scope === "full";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 p-4 sm:p-8">
      <div className="flex flex-col items-center gap-2 text-center">
        <CheckCircle className="size-14 text-success" />
        <h1 className="font-display text-3xl font-bold">
          Bạn đã hoàn thành bài làm!
        </h1>
        {test && <p className="text-muted-foreground">{test.title}</p>}
      </div>

      <div className="flex flex-col gap-3">
        {isFull ? (
          <div className="grid gap-4 md:grid-cols-3">
            <ScoreCard
              label="Điểm tổng"
              value={data.scores?.total}
              max={990}
              primary
            />
            <ScoreCard
              label="Listening"
              value={data.scores?.listening}
              max={495}
            />
            <ScoreCard label="Reading" value={data.scores?.reading} max={495} />
          </div>
        ) : scope === "listening" || scope === "reading" ? (
          <div className="mx-auto w-full max-w-sm">
            <ScoreCard
              label={scope === "listening" ? "Điểm Listening" : "Điểm Reading"}
              value={
                scope === "listening"
                  ? data.scores?.listening
                  : data.scores?.reading
              }
              max={495}
              primary
            />
          </div>
        ) : (
          <div className="mx-auto w-full max-w-sm">
            <Card className="bg-primary/5">
              <CardContent className="flex flex-col items-center gap-1">
                <span className="font-semibold text-primary">Số câu đúng</span>
                <span className="font-display text-5xl font-bold text-primary tabular-nums">
                  {correct}
                  <span className="text-2xl text-muted-foreground">
                    {" "}
                    / {total}
                  </span>
                </span>
                {total > 0 && (
                  <span className="text-sm text-muted-foreground">
                    {Math.round((correct / total) * 100)}% đúng
                  </span>
                )}
              </CardContent>
            </Card>
          </div>
        )}
        {isFull && (
          <p className="text-center text-xs text-muted-foreground">
            Điểm quy đổi của riêng bài này.
          </p>
        )}
      </div>

      <AttemptReportBlock
        attemptId={attemptId}
        questionNumbers={numbers}
        reviewWrongHref={review("&filter=wrong")}
        showCorrect={isFull}
      />

      <PathProgressBlock attemptId={attemptId} />

      <div className="flex flex-wrap justify-center gap-1 text-sm">
        <Button
          variant="ghost"
          render={<Link href="/practice/full-test" />}
          nativeButton={false}
        >
          <ArrowLeft /> Về danh sách đề
        </Button>
        <Button
          variant="ghost"
          render={<Link href={review()} />}
          nativeButton={false}
        >
          Xem lại tất cả câu
        </Button>
        <Button
          variant="ghost"
          render={
            <Link
              href={`/exam/${data.attempt.testId}?mode=practice&sourceAttemptId=${attemptId}&scope=${scope}&filter=wrong`}
            />
          }
          nativeButton={false}
        >
          Làm lại câu sai
        </Button>
      </div>
    </div>
  );
}

function ScoreCard({
  label,
  value,
  max,
  primary,
}: {
  label: string;
  value?: number;
  max: number;
  primary?: boolean;
}) {
  return (
    <Card className={cn(primary && "bg-primary/5")}>
      <CardContent className="flex flex-col items-center gap-1">
        <span className={cn("font-semibold", primary && "text-primary")}>
          {label}
        </span>
        <span
          className={cn(
            "font-display font-bold tabular-nums",
            primary ? "text-5xl text-primary" : "text-4xl",
          )}
        >
          {value ?? "—"}
        </span>
        <span className="text-sm text-muted-foreground">/ {max}</span>
      </CardContent>
    </Card>
  );
}
