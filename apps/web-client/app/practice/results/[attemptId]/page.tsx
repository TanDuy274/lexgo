"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { format } from "date-fns";
import { BookOpen, Loader2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CraneIcon } from "@/components/lexgo/crane-icon";
import { WrongWordsCard } from "@/components/practice/WrongWordsCard";
import {
  DetailedAnalysis,
  MasteryChanges,
  useAttemptReport,
  usePracticeSuggestion,
  WrongSummary,
} from "@/components/analytics/attempt-report";
import {
  nextPathTask,
  PathProgressLine,
  usePathAfterAttempt,
} from "@/components/analytics/path-progress";

type AttemptDetail = {
  attempt: {
    id: string;
    testId: string;
    scope?: string | null;
    mode?: string;
    startedAt?: string | null;
    submittedAt?: string | null;
  };
  scores?: { listening?: number; reading?: number; total?: number };
  answers?: { questionId: string; isCorrect?: boolean }[];
};
type TestInfo = {
  title: string;
  type: string;
  questions: { id: string; orderNo: number }[];
};

/**
 * Kết quả bài làm: "bài này thế nào, tôi có tiến bộ không" (artboard ResultV2 trên canvas).
 * Một thẻ chính (kết quả + thay đổi + lộ trình) → câu sai → hành động → phân tích chi tiết thu gọn.
 */
export default function ResultPage() {
  const params = useParams();
  const router = useRouter();
  const attemptId = params.attemptId as string;

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AttemptDetail | null>(null);
  const [test, setTest] = useState<TestInfo | null>(null);
  // Bộ từ vựng của đề luyện (admin tạo từ đề): gợi ý học sau khi làm
  const [deck, setDeck] = useState<{ id: string; wordCount: number } | null>(null);
  const [error, setError] = useState("");
  const report = useAttemptReport(attemptId);
  const ready = report && report !== "error" ? report : null;
  const pathState = usePathAfterAttempt(ready);
  const suggestion = usePracticeSuggestion(ready);

  useEffect(() => {
    if (!attemptId) return;
    (async () => {
      try {
        const res = await apiFetch(`/api/practice-svc/attempts/${attemptId}`);
        if (!res.ok) throw new Error("Không thể tải kết quả");
        const json = (await res.json()) as AttemptDetail;
        setData(json);
        // Loại đề (Full test mới có điểm quy đổi) + số câu trong đề cho phần câu sai
        const testRes = await apiFetch(
          `/api/content-svc/tests/${json.attempt.testId}`,
        ).catch(() => null);
        if (testRes?.ok) setTest((await testRes.json()) as TestInfo);
        const deckRes = await apiFetch(
          `/api/content-svc/vocabulary-sets?sourceTestId=${json.attempt.testId}`,
        ).catch(() => null);
        if (deckRes?.ok) {
          const decks = (await deckRes.json()) as { id: string; wordCount: number; locked?: boolean }[];
          const first = decks.find((d) => d.wordCount > 0 && !d.locked);
          if (first) setDeck(first);
        }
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
        <p className="mt-4 text-muted-foreground">Đang tải kết quả…</p>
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
  const wrongCount = total - correct;
  // Điểm quy đổi 10–990 chỉ có nghĩa với đề Full test làm đủ; đề luyện / mini hiện số câu đúng
  const isFull = test?.type === "full_test" && scope === "full";
  const skillScore =
    scope === "listening"
      ? data.scores?.listening
      : scope === "reading"
        ? data.scores?.reading
        : null;

  const { startedAt, submittedAt } = data.attempt;
  const minutes =
    startedAt && submittedAt
      ? Math.max(
          1,
          Math.round(
            (new Date(submittedAt).getTime() - new Date(startedAt).getTime()) /
              60000,
          ),
        )
      : null;
  const next = nextPathTask(pathState?.path ?? null) ?? suggestion;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-10 p-4 sm:py-12">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-[32px] leading-10 font-bold text-balance">
          {test?.title ?? "Kết quả bài làm"}
        </h1>
        {submittedAt && (
          <p className="text-sm text-muted-foreground">
            Nộp lúc {format(new Date(submittedAt), "HH:mm dd/MM/yyyy")}
            {minutes && ` · làm trong ${minutes} phút`}
          </p>
        )}
      </header>

      <Card>
        <CardContent className="flex flex-col gap-6">
          <div className="grid items-start gap-8 md:grid-cols-[16rem_minmax(0,1fr)] md:gap-10">
            {isFull ? (
              <div className="flex flex-col gap-1">
                <span className="text-sm font-semibold text-muted-foreground">
                  Điểm của bạn
                </span>
                <p className="flex items-baseline gap-2">
                  <span className="text-[56px] leading-[60px] font-extrabold text-primary">
                    {data.scores?.total ?? "—"}
                  </span>
                  <span className="text-xl text-muted-foreground">/ 990</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  Listening{" "}
                  <b className="text-foreground">
                    {data.scores?.listening ?? "—"}
                  </b>{" "}
                  · Reading{" "}
                  <b className="text-foreground">
                    {data.scores?.reading ?? "—"}
                  </b>
                </p>
              </div>
            ) : skillScore != null ? (
              <div className="flex flex-col gap-1">
                <span className="text-sm font-semibold text-muted-foreground">
                  Điểm {scope === "listening" ? "Listening" : "Reading"}
                </span>
                <p className="flex items-baseline gap-2">
                  <span className="text-[56px] leading-[60px] font-extrabold text-primary">
                    {skillScore}
                  </span>
                  <span className="text-xl text-muted-foreground">/ 495</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  Đúng {correct}/{total} câu
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                <span className="text-sm font-semibold text-muted-foreground">
                  Số câu đúng
                </span>
                <p className="flex items-baseline gap-2">
                  <span className="text-[56px] leading-[60px] font-extrabold text-primary">
                    {correct}
                  </span>
                  <span className="text-xl text-muted-foreground">
                    / {total}
                  </span>
                </p>
              </div>
            )}
            {ready ? (
              <MasteryChanges report={ready} />
            ) : report === undefined ? (
              <div
                className="flex flex-col gap-3"
                aria-busy="true"
                aria-label="Đang phân tích"
              >
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {report === "error"
                  ? "Chưa tải được phân tích bài làm."
                  : "Hệ thống vẫn đang phân tích bài làm. Tải lại trang sau ít phút để xem."}
              </p>
            )}
          </div>
          {ready?.retake && (
            <div className="rounded-lg bg-muted/60 px-4 py-3 text-sm">
              <p className="font-semibold">
                Làm lại đề:{" "}
                {ready.retake.delta > 0
                  ? `đúng thêm ${ready.retake.delta} câu so với lần đầu`
                  : ready.retake.delta < 0
                    ? `đúng ít hơn lần đầu ${-ready.retake.delta} câu`
                    : "số câu đúng bằng lần đầu"}
              </p>
              <p className="text-muted-foreground">
                {ready.retake.correct_first} → {ready.retake.correct_now} câu đúng trên {ready.retake.repeated_questions} câu bạn đã
                gặp. Các câu đã gặp không tính vào năng lực và điểm dự đoán (đề đo chỉ tính lần đầu).
              </p>
            </div>
          )}
          {pathState?.view && <PathProgressLine view={pathState.view} />}
        </CardContent>
      </Card>

      {ready && <WrongSummary report={ready} questionNumbers={numbers} />}

      <WrongWordsCard
        questionIds={answered.filter((a) => !a.isCorrect).map((a) => a.questionId)}
      />

      <div className="flex flex-wrap items-center gap-2">
        {next && (
          <Button
            size="lg"
            render={<Link href={next.href} />}
            nativeButton={false}
          >
            {next.label}
          </Button>
        )}
        <Button
          size="lg"
          variant={next ? "outline" : "default"}
          render={
            <Link href={wrongCount > 0 ? review("&filter=wrong") : review()} />
          }
          nativeButton={false}
        >
          {wrongCount > 0 ? "Xem lại câu sai" : "Xem lại bài"}
        </Button>
        {deck && (
          <Button
            size="lg"
            variant="outline"
            render={<Link href={`/library/vocab?deck=${deck.id}`} />}
            nativeButton={false}
          >
            <BookOpen />
            Học {deck.wordCount} từ vựng của đề
          </Button>
        )}
        {ready && (
          <Button
            size="lg"
            variant="outline"
            render={
              <Link
                href={`/ai-coach?attempt=${attemptId}&q=${encodeURIComponent(
                  `Phân tích giúp tôi bài ${test?.title ?? "vừa làm"}`,
                )}`}
              />
            }
            nativeButton={false}
          >
            <CraneIcon className="text-secondary" />
            Hỏi Coach về bài này
          </Button>
        )}
        <Button variant="link" render={<Link href="/" />} nativeButton={false}>
          Về tổng quan
        </Button>
      </div>

      {ready && <DetailedAnalysis report={ready} questionNumbers={numbers} />}
    </div>
  );
}
