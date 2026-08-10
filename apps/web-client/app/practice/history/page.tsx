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

  return (
    <div className="container mx-auto py-8 px-4 max-w-4xl">
      <div className="mb-8">
        <h1 className="text-3xl font-display font-bold">Lịch sử làm bài</h1>
        <p className="text-muted-foreground mt-2">
          Xem lại các bài thi và luyện tập bạn đã hoàn thành.
        </p>
      </div>

      {attempts.length === 0 ? (
        <Card className="flex flex-col items-center justify-center py-12 text-center">
          <Clock className="h-12 w-12 text-muted-foreground/50 mb-4" />
          <CardTitle className="text-xl">Chưa có lịch sử làm bài</CardTitle>
          <CardDescription className="mt-2 mb-6">
            Bạn chưa hoàn thành bài thi hay luyện tập nào.
          </CardDescription>
          <Button render={<Link href="/practice/full-test" />}>
            Bắt đầu luyện thi ngay
          </Button>
        </Card>
      ) : (
        <div className="grid gap-4">
          {attempts.map((attempt) => {
            const scopeInfo = getScopeBadgeInfo(attempt.scope);
            const totalScore = attempt.scores?.total || 0;
            const formattedDate = attempt.submittedAt
              ? format(new Date(attempt.submittedAt), "dd/MM/yyyy HH:mm")
              : "N/A";

            return (
              <Card
                key={attempt.id}
                className="overflow-hidden transition-all hover:shadow-md border-l-4"
                style={{ borderLeftColor: "var(--primary)" }}
              >
                <div className="flex flex-col sm:flex-row sm:items-center">
                  <div className="flex-1 p-5">
                    <div className="flex items-center gap-2 mb-3">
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

                    <h3 className="text-xl font-display font-semibold mb-1 flex items-center text-foreground">
                      {scopeInfo.icon} {scopeInfo.label}
                    </h3>
                    <div className="text-sm text-muted-foreground mb-3">
                      Mã đề:{" "}
                      <span className="font-mono bg-muted px-1.5 py-0.5 rounded text-xs">
                        {attempt.testId?.substring(0, 8)}
                      </span>
                    </div>

                    <div className="flex items-center text-sm font-medium text-muted-foreground">
                      <span className="flex items-center bg-muted/50 px-2.5 py-1 rounded-md">
                        <Clock className="mr-1.5 h-3.5 w-3.5" />
                        {formattedDate}
                      </span>
                    </div>
                  </div>

                  <div className="bg-muted/30 p-5 border-t sm:border-t-0 sm:border-l flex flex-row sm:flex-col items-center justify-between sm:justify-center min-w-35 gap-2">
                    <div className="text-center">
                      <div className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-1">
                        {attempt.scope === "listening"
                          ? "Listening"
                          : attempt.scope === "reading"
                            ? "Reading"
                            : attempt.scope?.startsWith("parts-")
                              ? "Kết quả"
                              : "Tổng điểm"}
                      </div>
                      <div className="text-3xl font-display font-bold text-primary">
                        {attempt.scope === "listening" ? (
                          attempt.scores?.listening
                        ) : attempt.scope === "reading" ? (
                          attempt.scores?.reading
                        ) : attempt.scope?.startsWith("parts-") ? (
                          <span className="text-2xl">
                            {attempt.scores?.partsCorrect}{" "}
                            <span className="text-sm text-muted-foreground font-normal">
                              / {attempt.scores?.partsTotal}
                            </span>
                          </span>
                        ) : (
                          totalScore
                        )}
                      </div>
                    </div>
                    <Link
                      href={`/practice/results/${attempt.id}`}
                      className="w-full sm:w-auto"
                    >
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 shrink-0 w-full"
                      >
                        Chi tiết <ArrowRight className="h-3.5 w-3.5" />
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
