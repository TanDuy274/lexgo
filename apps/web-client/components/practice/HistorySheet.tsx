"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import {
  Clock,
  Eye,
  RotateCcw,
  BookOpen,
  Headphones,
  FileText,
  Target,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface HistorySheetProps {
  testId: string;
  testTitle: string;
  children: React.ReactNode;
}

export function HistorySheet({
  testId,
  testTitle,
  children,
}: HistorySheetProps) {
  const [open, setOpen] = useState(false);
  const [attempts, setAttempts] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    async function fetchHistory() {
      setLoading(true);
      try {
        const { apiFetch } = await import("@/lib/api");
        const res = await apiFetch("/api/practice-svc/attempts");
        if (res.ok) {
          const data = await res.json();
          // Filter attempts for this specific test
          setAttempts(data.filter((a: any) => a.testId === testId));
        }
      } catch (err) {
        console.error("Error fetching history:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchHistory();
  }, [open, testId]);

  const getScopeBadgeInfo = (scope: string) => {
    if (scope === "listening")
      return {
        icon: <Headphones className="mr-1 h-3 w-3" />,
        label: "Listening",
      };
    if (scope === "reading")
      return {
        icon: <BookOpen className="mr-1 h-3 w-3" />,
        label: "Reading",
      };
    if (scope === "full")
      return {
        icon: <FileText className="mr-1 h-3 w-3" />,
        label: "Full Test",
      };
    if (scope?.startsWith("parts-")) {
      const parts = scope
        .replace("parts-", "")
        .split("_")
        .map((p) => p.replace("part", "Part "))
        .join(", ");
      return {
        icon: <Target className="mr-1 h-3 w-3" />,
        label: `Luyện tập ${parts}`,
      };
    }
    return {
      icon: <FileText className="mr-1 h-3 w-3" />,
      label: scope || "Luyện tập",
    };
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={children as any} nativeButton={false} />
      <SheetContent className="w-full sm:max-w-md overflow-y-auto z-50">
        <SheetHeader className="mb-6">
          <SheetTitle className="text-xl">
            Lịch sử làm bài
            <div className="text-sm font-normal text-muted-foreground mt-1 truncate">
              {testTitle}
            </div>
          </SheetTitle>
        </SheetHeader>

        <div className="flex flex-col gap-4 px-4 pb-6">
          {loading ? (
            <div className="flex h-32 items-center justify-center">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent"></div>
            </div>
          ) : attempts.length === 0 ? (
            <Card className="flex flex-col items-center justify-center py-10 text-center bg-muted/20 border-dashed">
              <Clock className="h-8 w-8 text-muted-foreground/50 mb-3" />
              <div className="font-medium">Chưa có lịch sử</div>
              <div className="text-sm text-muted-foreground mt-1">
                Bạn chưa hoàn thành bài này lần nào
              </div>
            </Card>
          ) : (
            attempts.map((attempt) => {
              const scopeInfo = getScopeBadgeInfo(attempt.scope);
              const totalScore = attempt.scores?.total || 0;
              const formattedDate = attempt.submittedAt
                ? format(new Date(attempt.submittedAt), "dd/MM/yyyy HH:mm")
                : "N/A";
              // Bài không đủ Nghe + Đọc (luyện theo Part, đề luyện một kỹ năng) không có điểm tổng
              const isPartPractice =
                attempt.scope?.startsWith("parts-") ||
                (attempt.scope !== "listening" &&
                  attempt.scope !== "reading" &&
                  !totalScore);

              // Số câu chưa đúng của lượt này (lượt đúng hết thì không có gì để làm lại)
              const wrongCount = Math.max(
                0,
                (attempt.scores?.partsTotal ?? 0) - (attempt.scores?.partsCorrect ?? 0),
              );

              return (
                <Card
                  key={attempt.id}
                  className="p-4 overflow-hidden shadow-sm"
                >
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <div className="flex items-center text-xs font-medium text-muted-foreground bg-muted/50 px-2 py-1 rounded w-fit mb-2">
                        <Clock className="mr-1.5 h-3 w-3" />
                        {formattedDate}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge
                          variant="outline"
                          className="h-5 py-0 text-[10px]"
                        >
                          {scopeInfo.icon} {scopeInfo.label}
                        </Badge>
                        <Badge
                          variant={
                            attempt.mode === "exam" ? "default" : "secondary"
                          }
                          className="text-[10px] py-0 h-5"
                        >
                          {attempt.mode === "exam" ? "Thi thật" : "Luyện tập"}
                        </Badge>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider mb-0.5">
                        {attempt.scope === "listening"
                          ? "Điểm Nghe"
                          : attempt.scope === "reading"
                            ? "Điểm Đọc"
                            : isPartPractice
                              ? "Số câu đúng"
                              : "Tổng điểm"}
                      </div>
                      <div className="text-2xl font-display font-bold text-primary leading-none">
                        {attempt.scope === "listening" ? (
                          attempt.scores?.listening
                        ) : attempt.scope === "reading" ? (
                          attempt.scores?.reading
                        ) : isPartPractice ? (
                          <span>
                            {attempt.scores?.partsCorrect}{" "}
                            <span className="text-xs text-muted-foreground font-normal">
                              / {attempt.scores?.partsTotal}
                            </span>
                          </span>
                        ) : (
                          totalScore
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 border-t pt-4">
                    <Button
                      size="sm"
                      variant="outline"
                      render={
                        <Link
                          href={`/exam/${attempt.testId}?mode=review&attemptId=${attempt.id}&scope=${attempt.scope || "full"}`}
                        />
                      }
                      nativeButton={false}
                    >
                      <Eye /> Xem lại
                    </Button>
                    {wrongCount > 0 ? (
                      <Button
                        size="sm"
                        render={
                          <Link
                            href={`/exam/${attempt.testId}?mode=practice&sourceAttemptId=${attempt.id}&scope=${attempt.scope || "full"}&filter=wrong`}
                          />
                        }
                        nativeButton={false}
                      >
                        <RotateCcw /> Làm lại câu sai ({wrongCount})
                      </Button>
                    ) : (
                      <Button size="sm" disabled title="Lần này bạn không sai câu nào">
                        <RotateCcw /> Làm lại câu sai
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
