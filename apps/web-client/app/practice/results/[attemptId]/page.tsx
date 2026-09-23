"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Loader2,
  ArrowLeft,
  CheckCircle,
  AlertTriangle,
  Clock,
  Target,
} from "lucide-react";
import Link from "next/link";

export default function ResultPage() {
  const params = useParams();
  const router = useRouter();
  const attemptId = params.attemptId as string;

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchResult = async () => {
      try {
        const res = await apiFetch(`/api/practice-svc/attempts/${attemptId}`);
        if (!res.ok) {
          throw new Error("Không thể tải kết quả");
        }
        const json = await res.json();

        // Fetch test details to get total questions based on scope
        try {
          const testRes = await apiFetch(
            `/api/content-svc/tests/${json.attempt.testId}?scope=${json.attempt.scope || "full"}`,
          );
          if (testRes.ok) {
            const testJson = await testRes.json();
            const totalQuestions =
              testJson.parts?.reduce(
                (acc: number, p: any) => acc + (p.questions?.length || 0),
                0,
              ) || 0;
            json.totalQuestions = totalQuestions;
          }
        } catch (e) {
          console.error(
            "Failed to fetch test details for total questions count",
            e,
          );
        }

        setData(json);
      } catch (err: any) {
        setError(err.message || "Đã có lỗi xảy ra");
      } finally {
        setLoading(false);
      }
    };

    if (attemptId) {
      fetchResult();
    }
  }, [attemptId]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="mt-4 text-muted-foreground">Đang tải điểm...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <p className="text-destructive mb-4">{error}</p>
        <Button onClick={() => router.push("/practice/full-test")}>
          Quay lại danh sách đề thi
        </Button>
      </div>
    );
  }

  const { scores } = data;

  return (
    <div className="container max-w-4xl py-10 mx-auto">
      <div className="text-center mb-10">
        <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
        <h1 className="text-3xl font-bold mb-2">
          Chúc mừng bạn đã hoàn thành bài thi!
        </h1>
        <p className="text-muted-foreground text-lg">
          Dưới đây là kết quả của bạn
        </p>
      </div>

      {data.weakestPart && (
        <div className="mb-10 bg-orange-50 border border-orange-200 rounded-2xl p-6 flex flex-col md:flex-row items-center justify-between gap-6 shadow-sm">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-full bg-orange-100 flex items-center justify-center text-orange-500 shrink-0">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-800 mb-1">Cảnh báo: Bạn đang yếu Part {data.weakestPart.partId}</h3>
              <p className="text-slate-600">Trong bài thi này, tỉ lệ đúng của Part {data.weakestPart.partId} chỉ đạt <span className="font-bold text-orange-600">{data.weakestPart.accuracy}%</span>. Bạn nên khắc phục ngay để cải thiện điểm số tổng.</p>
            </div>
          </div>
          <Link href={`/practice/targeted?id=${data.weakestPart.partId}&type=part`} className="shrink-0">
            <Button className="bg-orange-500 hover:bg-orange-600 text-white font-bold px-6 py-5 rounded-xl shadow-md transition-transform hover:scale-105 flex items-center gap-2">
              Luyện Part {data.weakestPart.partId} Ngay <Target className="w-4 h-4" />
            </Button>
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10 justify-center">
        {(!data.attempt.scope || data.attempt.scope === "full") && (
          <>
            <Card className="border-primary/20 bg-primary/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-center text-primary text-xl">
                  Điểm Tổng
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-5xl font-bold text-center text-primary">
                  {scores?.total}
                </p>
                <p className="text-center text-muted-foreground mt-2">/ 990</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-center text-lg">Listening</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-4xl font-bold text-center">
                  {scores?.listening}
                </p>
                <p className="text-center text-muted-foreground mt-2">/ 495</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-center text-lg">Reading</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-4xl font-bold text-center">
                  {scores?.reading}
                </p>
                <p className="text-center text-muted-foreground mt-2">/ 495</p>
              </CardContent>
            </Card>
          </>
        )}

        {data.attempt.scope === "listening" && (
          <Card className="md:col-start-2 border-primary/20 bg-primary/5">
            <CardHeader className="pb-2">
              <CardTitle className="text-center text-primary text-xl">
                Điểm Listening
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-5xl font-bold text-center text-primary">
                {scores?.listening}
              </p>
              <p className="text-center text-muted-foreground mt-2">/ 495</p>
            </CardContent>
          </Card>
        )}

        {data.attempt.scope === "reading" && (
          <Card className="md:col-start-2 border-primary/20 bg-primary/5">
            <CardHeader className="pb-2">
              <CardTitle className="text-center text-primary text-xl">
                Điểm Reading
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-5xl font-bold text-center text-primary">
                {scores?.reading}
              </p>
              <p className="text-center text-muted-foreground mt-2">/ 495</p>
            </CardContent>
          </Card>
        )}

        {data.attempt.scope?.startsWith("parts-") && (
          <Card className="md:col-start-2 border-primary/20 bg-primary/5">
            <CardHeader className="pb-2">
              <CardTitle className="text-center text-primary text-xl">
                Kết quả{" "}
                {data.attempt.scope
                  .replace("parts-", "")
                  .split("_")
                  .map((p: string) => p.replace("part", "Part "))
                  .join(", ")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-5xl font-bold text-center text-primary">
                {data.answers?.filter((a: any) => a.isCorrect).length || 0}
              </p>
              <p className="text-center text-muted-foreground mt-2">
                / {data.totalQuestions || data.answers?.length || 0} câu
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Detailed Attempt Review Sections */}
      <div className="flex flex-col md:flex-row justify-center gap-6 mb-10">
        {data.grammarMissed && data.grammarMissed.length > 0 && (
          <Card className="w-full md:max-w-md flex-1 border-destructive/20 bg-destructive/5">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5" /> Chủ điểm ngữ pháp sai
                nhiều
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {data.grammarMissed.map((item: any, i: number) => (
                  <li
                    key={i}
                    className="flex justify-between items-center text-sm border-b border-destructive/10 pb-2"
                  >
                    <span className="font-medium text-foreground">
                      {item.topic}
                    </span>
                    <span className="text-destructive font-semibold text-xs bg-destructive/10 px-2 py-1 rounded-full">
                      Sai {item.count} câu
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        {data.slowQuestions && data.slowQuestions.length > 0 && (
          <Card className="w-full md:max-w-md flex-1 border-orange-500/20 bg-orange-500/5">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg flex items-center gap-2 text-orange-600">
                <Clock className="h-5 w-5" /> Câu hỏi vượt quá thời gian
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {data.slowQuestions.slice(0, 5).map((item: any, i: number) => (
                  <li
                    key={i}
                    className="flex justify-between items-center text-sm border-b border-orange-500/10 pb-2"
                  >
                    <span className="font-medium text-foreground">
                      Part {item.part_id}
                    </span>
                    <span className="text-orange-600 font-semibold text-xs bg-orange-500/10 px-2 py-1 rounded-full">
                      {Math.round(item.time_spent_seconds)} giây
                    </span>
                  </li>
                ))}
                {data.slowQuestions.length > 5 && (
                  <li className="text-center text-xs text-muted-foreground pt-1">
                    Và {data.slowQuestions.length - 5} câu khác...
                  </li>
                )}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="flex flex-wrap justify-center gap-4">
        <Button
          variant="outline"
          onClick={() => router.push("/practice/full-test")}
        >
          <ArrowLeft className="mr-2 h-4 w-4" /> Về danh sách đề
        </Button>
        <Button
          variant="secondary"
          onClick={() =>
            router.push(
              `/exam/${data.attempt.testId}?mode=review&attemptId=${attemptId}&scope=${data.attempt.scope || "full"}`,
            )
          }
        >
          Xem lại tất cả
        </Button>
        <Button
          variant="outline"
          className="border-orange-500 text-orange-500 hover:bg-orange-500/10"
          onClick={() =>
            router.push(
              `/exam/${data.attempt.testId}?mode=review&attemptId=${attemptId}&scope=${data.attempt.scope || "full"}&filter=wrong`,
            )
          }
        >
          Xem câu sai
        </Button>
        <Button
          className="bg-primary hover:bg-primary/90"
          onClick={() =>
            router.push(
              `/exam/${data.attempt.testId}?mode=practice&sourceAttemptId=${attemptId}&scope=${data.attempt.scope || "full"}&filter=wrong`,
            )
          }
        >
          Làm lại câu sai
        </Button>
      </div>
    </div>
  );
}
