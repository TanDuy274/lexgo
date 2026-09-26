import Link from "next/link";
import { FileText, Play, Trophy, History } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { Test } from "@/types/practice";
import { HistorySheet } from "../HistorySheet";

export function TestCard({
  test,
  onClick,
}: {
  test: Test;
  onClick: () => void;
}) {
  return (
    <div onClick={onClick} className="group text-left h-full cursor-pointer">
      <Card className="h-full border-0 shadow-(--shadow-card) transition hover:-translate-y-0.5 hover:shadow-lg">
        <CardContent className="flex h-full flex-col p-5">
          <div className="mb-3 flex items-start justify-between">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-linear-to-br from-primary/15 to-accent/20 text-primary">
              <FileText className="h-5 w-5" />
            </div>
            <div className="flex gap-1">
              {test.isNew && (
                <Badge className="bg-accent/20 text-accent-foreground">
                  Mới
                </Badge>
              )}
              {test.isHot && (
                <Badge className="bg-destructive/15 text-destructive">
                  Hot
                </Badge>
              )}
            </div>
          </div>
          <div className="font-display text-base font-semibold leading-tight">
            {test.title}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {[
              test.totalQuestions ? `${test.totalQuestions} câu` : null,
              test.durationMinutes ? `${test.durationMinutes} phút` : null,
              test.difficulty === "easy" ? "Dễ"
                : test.difficulty === "hard" ? "Khó"
                : test.difficulty === "medium" ? "Trung bình"
                : test.difficulty || null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
          {test.myAttempts ? (
            <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-success/10 px-2.5 py-1.5 text-xs font-medium text-success">
              <Trophy className="h-3.5 w-3.5" />
              Đã làm {test.myAttempts} lần
              {test.bestResult ? ` · Tốt nhất ${test.bestResult}` : ""}
            </div>
          ) : (
            <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
              Chưa làm bao giờ
            </div>
          )}
          <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs font-medium text-primary">
            <div onClick={(e) => e.stopPropagation()}>
              <HistorySheet testId={test.id} testTitle={test.title}>
                <div className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors cursor-pointer">
                  <History className="h-3.5 w-3.5" />
                  Lịch sử
                </div>
              </HistorySheet>
            </div>
            <div className="flex items-center gap-1">
              <span>Bắt đầu</span>
              <Play className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
