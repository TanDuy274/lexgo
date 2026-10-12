"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Play, Trophy, History, Trash2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Test } from "@/types/practice";
import { HistorySheet } from "../HistorySheet";
import { useExamDraft } from "@/hooks/use-exam-draft";

const MODE_LABEL: Record<string, string> = { exam: "Luyện thi", practice: "Luyện tập" };

/** "full" / "all" = cả đề → không ghi thêm; còn lại ghi phạm vi (Nghe, Đọc, các Part đã chọn) */
function scopeLabel(scope: string) {
  if (scope === "listening") return "Nghe";
  if (scope === "reading") return "Đọc";
  if (scope.startsWith("parts-"))
    return scope.replace("parts-", "").split("_").map((p) => p.replace("part", "Part ")).join(", ");
  return "";
}

function timeAgo(ts: number) {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return "vừa xong";
  if (m < 60) return `${m} phút trước`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} giờ trước`;
  return `${Math.floor(m / (60 * 24))} ngày trước`;
}

export function TestCard({
  test,
  onClick,
}: {
  test: Test;
  onClick: () => void;
}) {
  const router = useRouter();
  const { draft, discard } = useExamDraft(test.id);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const draftScopeLabel = draft ? scopeLabel(draft.scope) : "";
  // Nháp cả đề ("full" / "all") không lưu tổng thì lấy tổng của đề
  const draftTotal = draft?.total ?? (draft && !draftScopeLabel ? (test.totalQuestions ?? null) : null);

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
          {draft && (
            <div
              className="mt-3 rounded-lg border border-primary/30 bg-primary/5 p-2.5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-primary">
                <span>
                  Đang làm dở · {draft.answered}
                  {draftTotal ? `/${draftTotal}` : ""} câu
                </span>
                <button
                  type="button"
                  title="Xóa tiến độ"
                  onClick={() => setConfirmDiscard(true)}
                  className="rounded p-0.5 text-muted-foreground transition hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              {draftTotal ? (
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-primary/15">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${Math.min(100, (draft.answered / draftTotal) * 100)}%` }}
                  />
                </div>
              ) : null}
              <div className="mt-1 text-[11px] text-muted-foreground">
                {[MODE_LABEL[draft.mode] ?? draft.mode, draftScopeLabel, timeAgo(draft.savedAt)]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
              {/* Nằm trong khối này để bấm trong hộp thoại không lan lên card (mở hộp thoại bắt đầu làm bài) */}
              <Dialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
                <DialogContent className="max-w-md">
                  <DialogHeader>
                    <DialogTitle>Xóa tiến độ làm dở?</DialogTitle>
                    <DialogDescription>
                      Bạn đã làm {draft.answered}
                      {draftTotal ? `/${draftTotal}` : ""} câu của “{test.title}”. Xóa rồi sẽ không khôi phục được và
                      lần sau bạn làm lại từ đầu.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button variant="ghost" onClick={() => setConfirmDiscard(false)}>
                      Giữ lại
                    </Button>
                    <Button
                      variant="destructive"
                      onClick={() => {
                        setConfirmDiscard(false);
                        discard();
                      }}
                    >
                      Xóa tiến độ
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          )}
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
            {draft ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  router.push(`/exam/${test.id}?mode=${draft.mode}&scope=${draft.scope}`);
                }}
                className="flex cursor-pointer items-center gap-1 rounded-full bg-primary px-3 py-1 text-primary-foreground transition hover:opacity-90"
              >
                <span>Làm tiếp</span>
                <Play className="h-3.5 w-3.5" />
              </button>
            ) : (
              <div className="flex items-center gap-1">
                <span>Bắt đầu</span>
                <Play className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
