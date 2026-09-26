"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import {
  ArrowRight,
  FileText,
  Headphones,
  BookOpen,
  Clock,
  Target,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
  CardFooter,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default function PracticeHistoryPage() {
  const [attempts, setAttempts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchHistory() {
      try {
        const { apiFetch } = await import("@/lib/api");
        const res = await apiFetch("/api/practice-svc/attempts");
        if (res.ok) {
          const data = await res.json();
          setAttempts(data);
        }
      } catch (err) {
        console.error("Error fetching history:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchHistory();
  }, []);

  const getScopeBadgeInfo = (scope: string) => {
    if (scope === "listening")
      return {
        icon: <Headphones className="mr-1.5 h-4 w-4" />,
        badgeIcon: <Headphones className="mr-1 h-3 w-3" />,
        label: "Bài thi Listening",
        color: "bg-blue-500/10 text-blue-600 border-blue-200",
      };
    if (scope === "reading")
      return {
        icon: <BookOpen className="mr-1.5 h-4 w-4" />,
        badgeIcon: <BookOpen className="mr-1 h-3 w-3" />,
        label: "Bài thi Reading",
        color: "bg-orange-500/10 text-orange-600 border-orange-200",
      };
    if (scope === "full")
      return {
        icon: <FileText className="mr-1.5 h-4 w-4" />,
        badgeIcon: <FileText className="mr-1 h-3 w-3" />,
        label: "Full Test",
        color: "bg-emerald-500/10 text-emerald-600 border-emerald-200",
      };
    if (scope?.startsWith("parts-")) {
      const parts = scope
        .replace("parts-", "")
        .split("_")
        .map((p) => p.replace("part", "Part "))
        .join(", ");
      return {
        icon: <Target className="mr-1.5 h-4 w-4" />,
        badgeIcon: <Target className="mr-1 h-3 w-3" />,
        label: `Luyện tập ${parts}`,
        color: "bg-purple-500/10 text-purple-600 border-purple-200",
      };
    }
    return {
      icon: <FileText className="mr-1.5 h-4 w-4" />,
      badgeIcon: <FileText className="mr-1 h-3 w-3" />,
      label: scope || "Luyện tập",
      color: "bg-gray-500/10 text-gray-600 border-gray-200",
    };
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
      </div>
    );
  }

  const totalAttempts = attempts.length;
  const highestScore =
    attempts.length > 0
      ? Math.max(...attempts.map((a) => a.scores?.total || 0))
      : 0;
  const examCount = attempts.filter((a) => a.mode === "exam").length;

  return (
    <div className="container mx-auto py-8 px-4 max-w-5xl">
      <div className="mb-8">
        <h1 className="text-3xl font-display font-bold">Lịch sử làm bài</h1>
        <p className="text-muted-foreground mt-2">
          Xem lại các bài thi và luyện tập bạn đã hoàn thành.
        </p>
      </div>

      {!loading && attempts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
          <Card className="bg-primary/5 border-primary/20">
            <CardContent className="p-6 flex items-center gap-4">
              <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                <Target className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  Tổng lượt làm bài
                </p>
                <h3 className="text-2xl font-bold font-display">
                  {totalAttempts}
                </h3>
              </div>
            </CardContent>
          </Card>
          <Card className="bg-green-500/5 border-green-500/20">
            <CardContent className="p-6 flex items-center gap-4">
              <div className="h-12 w-12 rounded-full bg-green-500/10 flex items-center justify-center text-green-600">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  Lượt thi thật (Exam)
                </p>
                <h3 className="text-2xl font-bold font-display text-green-700">
                  {examCount}
                </h3>
              </div>
            </CardContent>
          </Card>
          <Card className="bg-orange-500/5 border-orange-500/20">
            <CardContent className="p-6 flex items-center gap-4">
              <div className="h-12 w-12 rounded-full bg-orange-500/10 flex items-center justify-center text-orange-600">
                <Target className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  Điểm cao nhất
                </p>
                <h3 className="text-2xl font-bold font-display text-orange-700">
                  {highestScore}
                </h3>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {attempts.length === 0 ? (
        <Card className="flex flex-col items-center justify-center py-16 text-center">
          <div className="h-20 w-20 rounded-full bg-muted/50 flex items-center justify-center mb-6">
            <Clock className="h-10 w-10 text-muted-foreground/60" />
          </div>
          <CardTitle className="text-2xl font-display">
            Chưa có lịch sử làm bài
          </CardTitle>
          <CardDescription className="mt-2 mb-8 text-base">
            Bạn chưa hoàn thành bài thi hay luyện tập nào. Bắt đầu ngay hôm nay!
          </CardDescription>
          <Button size="lg" render={<Link href="/practice/full-test" />} nativeButton={false}>
            Bắt đầu luyện thi ngay <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </Card>
      ) : (
        <div className="grid gap-6">
          {attempts.map((attempt) => {
            const scopeInfo = getScopeBadgeInfo(attempt.scope);
            const totalScore = attempt.scores?.total || 0;
            const formattedDate = attempt.submittedAt
              ? format(new Date(attempt.submittedAt), "dd/MM/yyyy HH:mm")
              : "N/A";

            const isPartPractice = attempt.scope?.startsWith("parts-");

            return (
              <Card
                key={attempt.id}
                className="overflow-hidden transition-all hover:shadow-md border-l-4"
                style={{ borderLeftColor: "var(--primary)" }}
              >
                <div className="p-5 sm:p-6">
                  {/* Top Header: Badges & Date */}
                  <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className={scopeInfo.color}>
                        {scopeInfo.badgeIcon} {scopeInfo.label}
                      </Badge>
                      <Badge
                        variant={
                          attempt.mode === "exam" ? "default" : "secondary"
                        }
                      >
                        {attempt.mode === "exam" ? "Thi thật" : "Luyện tập"}
                      </Badge>
                      {attempt.status === "submitted" && (
                        <Badge
                          variant="outline"
                          className="bg-green-500/10 text-green-600 border-green-200"
                        >
                          <CheckCircle2 className="mr-1 h-3 w-3" /> Đã nộp
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center text-sm font-medium text-muted-foreground bg-muted/40 px-3 py-1.5 rounded-md">
                      <Clock className="mr-1.5 h-3.5 w-3.5" />
                      {formattedDate}
                    </div>
                  </div>

                  {/* Main Content: Title & Score */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                    <div className="flex-1">
                      <h3 className="text-2xl font-display font-semibold mb-2 flex items-center text-foreground">
                        {scopeInfo.icon} {scopeInfo.label}
                      </h3>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <span>Mã đề:</span>
                        <span className="font-mono bg-muted/60 px-2 py-0.5 rounded text-xs">
                          {attempt.testId?.substring(0, 8)}
                        </span>
                      </div>
                    </div>

                    {/* Score Section */}
                    <div className="flex items-center gap-6 bg-muted/20 px-6 py-4 rounded-xl border border-border/50">
                      <div className="text-center">
                        <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                          {isPartPractice ? "Số câu đúng" : "Tổng điểm"}
                        </div>
                        <div className="text-4xl font-display font-bold text-primary">
                          {attempt.scope === "listening" ? (
                            attempt.scores?.listening
                          ) : attempt.scope === "reading" ? (
                            attempt.scores?.reading
                          ) : isPartPractice ? (
                            <span className="text-3xl">
                              {attempt.scores?.partsCorrect}{" "}
                              <span className="text-lg text-muted-foreground font-normal">
                                / {attempt.scores?.partsTotal}
                              </span>
                            </span>
                          ) : (
                            totalScore
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Footer: Buttons */}
                  <div className="mt-6 pt-5 border-t flex flex-wrap items-center gap-3">
                    <Link
                      href={`/practice/results/${attempt.id}`}
                      className="flex-1 sm:flex-none"
                    >
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full sm:w-auto"
                      >
                        Chi tiết <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                      </Button>
                    </Link>
                    <Link
                      href={`/exam/${attempt.testId}?mode=review&attemptId=${attempt.id}&scope=${attempt.scope || "full"}`}
                      className="flex-1 sm:flex-none"
                    >
                      <Button size="sm" variant="secondary" className="w-full sm:w-auto">
                        Xem lại tất cả
                      </Button>
                    </Link>
                    <Link
                      href={`/exam/${attempt.testId}?mode=review&attemptId=${attempt.id}&scope=${attempt.scope || "full"}&filter=wrong`}
                      className="flex-1 sm:flex-none"
                    >
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full sm:w-auto border-orange-500 text-orange-500 hover:bg-orange-500/10 hover:text-orange-600"
                      >
                        Xem câu sai
                      </Button>
                    </Link>
                    <Link
                      href={`/exam/${attempt.testId}?mode=practice&sourceAttemptId=${attempt.id}&scope=${attempt.scope || "full"}&filter=wrong`}
                      className="flex-1 sm:flex-none"
                    >
                      <Button size="sm" className="w-full sm:w-auto bg-primary hover:bg-primary/90">
                        Làm lại câu sai
                      </Button>
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
