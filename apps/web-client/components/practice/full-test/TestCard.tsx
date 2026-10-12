"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Check,
  FileText,
  History,
  Play,
  RotateCcw,
  SignalHigh,
  SignalLow,
  SignalMedium,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Test } from "@/types/practice";
import { HistorySheet } from "../HistorySheet";
import { useExamDraft } from "@/hooks/use-exam-draft";
import { timeAgo } from "@/lib/time-ago";
import { cn } from "@/lib/utils";
import { skillCounts } from "@/lib/toeic";

const MODE_LABEL: Record<string, string> = {
  exam: "Luyện thi",
  practice: "Luyện tập",
};
const TYPE_LABEL: Record<string, string> = {
  full_test: "Full test",
  mini_test: "Mini test",
  part_practice: "Luyện Part",
};

/** "full" / "all" = cả đề → không ghi thêm; còn lại ghi phạm vi (Nghe, Đọc, các Part đã chọn) */
function scopeLabel(scope: string) {
  if (scope === "listening") return "Nghe";
  if (scope === "reading") return "Đọc";
  if (scope.startsWith("parts-"))
    return scope
      .replace("parts-", "")
      .split("_")
      .map((p) => p.replace("part", "Part "))
      .join(", ");
  return "";
}

/** Số câu của một phạm vi làm bài (theo số câu thật từng Part của đề); không biết thì null */
function scopeTotal(test: Test, scope: string): number | null {
  const pc = test.partCounts;
  if (!pc) return test.totalQuestions ?? null;
  const c = skillCounts(pc);
  if (scope === "listening") return c.listening;
  if (scope === "reading") return c.reading;
  if (scope.startsWith("parts-"))
    return scope
      .replace("parts-", "")
      .split("_")
      .reduce((n, p) => n + (pc[`P${p.replace("part", "")}`] ?? 0), 0);
  return c.total || test.totalQuestions || null;
}

function difficultyInfo(d?: string) {
  if (d === "easy" || d === "Dễ")
    return { label: "Dễ", Icon: SignalLow, cls: "text-success" };
  if (d === "hard" || d === "Khó")
    return { label: "Khó", Icon: SignalHigh, cls: "text-destructive" };
  if (d === "medium" || d === "Trung bình")
    return { label: "Trung bình", Icon: SignalMedium, cls: "text-warning" };
  return d
    ? { label: d, Icon: SignalMedium, cls: "text-muted-foreground" }
    : null;
}

const ICON_BTN =
  "relative grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground";

/** Tooltip của dự án thay cho thuộc tính title (title của trình duyệt hiện chậm, dễ bị che) */
function Tip({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function TestCard({
  test,
  onClick,
  onStart,
}: {
  test: Test;
  onClick: () => void;
  /** Có thì cuối card hiện hai nút "Thi thử" / "Luyện tập" (mở hộp thoại chọn phạm vi ở đúng chế độ); không thì một nút "Bắt đầu" */
  onStart?: (mode: "exam" | "practice") => void;
}) {
  const router = useRouter();
  const { draft, discard } = useExamDraft(test.id);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const draftScopeLabel = draft ? scopeLabel(draft.scope) : "";
  // Nháp cả đề ("full" / "all") không lưu tổng thì lấy tổng của đề
  const draftTotal =
    draft?.total ??
    (draft && !draftScopeLabel ? (test.totalQuestions ?? null) : null);

  const last = test.lastAttempt;
  const lastTotal = last ? scopeTotal(test, last.scope) : null;
  const wrong = last ? Math.max(0, last.answered - last.correct) : 0;
  const difficulty = difficultyInfo(test.difficulty);

  const resume = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (draft)
      router.push(`/exam/${test.id}?mode=${draft.mode}&scope=${draft.scope}`);
  };

  return (
    <div onClick={onClick} className="group text-left h-full cursor-pointer">
      <Card className="h-full border-0 shadow-(--shadow-card) transition hover:-translate-y-0.5 hover:shadow-lg">
        <CardContent className="flex h-full flex-col p-5">
          <div className="mb-3 flex items-start justify-between gap-2">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-linear-to-br from-primary/15 to-accent/20 text-primary">
              <FileText className="h-5 w-5" />
            </div>
            <div
              className="flex items-center gap-1"
              onClick={(e) => e.stopPropagation()}
            >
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
              {/* Làm lại các câu sai của lượt gần nhất; số đỏ = số câu sai */}
              {last && wrong > 0 && (
                <Tip label={`Làm lại ${wrong} câu sai của lần làm gần nhất`}>
                  {/* Nút (không phải thẻ <a>) nên trình duyệt không hiện đường link ở góc dưới */}
                  <button
                    type="button"
                    aria-label={`Làm lại ${wrong} câu sai`}
                    onClick={() =>
                      router.push(
                        `/exam/${test.id}?mode=practice&sourceAttemptId=${last.id}&scope=${last.scope}&filter=wrong`,
                      )
                    }
                    className={cn(
                      ICON_BTN,
                      "text-destructive hover:text-destructive",
                    )}
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-white">
                      {wrong > 99 ? "99+" : wrong}
                    </span>
                  </button>
                </Tip>
              )}
              <Tip label="Lịch sử làm bài">
                <HistorySheet testId={test.id} testTitle={test.title}>
                  <button
                    type="button"
                    aria-label="Lịch sử làm bài"
                    className={ICON_BTN}
                  >
                    <History className="h-4 w-4" />
                  </button>
                </HistorySheet>
              </Tip>
            </div>
          </div>

          <div className="font-display text-base font-semibold leading-tight">
            {test.title}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {[
              test.totalQuestions ? `${test.totalQuestions} câu` : null,
              test.durationMinutes ? `${test.durationMinutes} phút` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {difficulty && (
              <span
                className={cn(
                  "flex items-center gap-1 text-sm font-semibold",
                  difficulty.cls,
                )}
              >
                <difficulty.Icon className="h-4 w-4" />
                {difficulty.label}
              </span>
            )}
            {test.type && TYPE_LABEL[test.type] && (
              <span className="rounded-full border border-warning/40 bg-warning/10 px-2.5 py-0.5 text-xs font-semibold text-warning-foreground">
                {TYPE_LABEL[test.type]}
              </span>
            )}
          </div>

          {/* Kết quả lần làm gần nhất: đã làm / tổng · đúng · sai */}
          {last && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold">
              <span className="text-success">
                {last.answered}
                {lastTotal ? `/${lastTotal}` : ""}
              </span>
              <span className="flex items-center gap-1 text-success">
                <Check className="h-4 w-4" /> {last.correct}
              </span>
              <span className="flex items-center gap-1 text-destructive">
                <X className="h-4 w-4" /> {wrong}
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                lần gần nhất
              </span>
            </div>
          )}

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
                <Tip label="Xóa tiến độ">
                  <button
                    type="button"
                    aria-label="Xóa tiến độ"
                    onClick={() => setConfirmDiscard(true)}
                    className="cursor-pointer rounded p-0.5 text-muted-foreground transition hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </Tip>
              </div>
              {draftTotal ? (
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-primary/15">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{
                      width: `${Math.min(100, (draft.answered / draftTotal) * 100)}%`,
                    }}
                  />
                </div>
              ) : null}
              <div className="mt-1 text-[11px] text-muted-foreground">
                {[
                  MODE_LABEL[draft.mode] ?? draft.mode,
                  draftScopeLabel,
                  timeAgo(draft.savedAt),
                ]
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
                      {draftTotal ? `/${draftTotal}` : ""} câu của “{test.title}
                      ”. Xóa rồi sẽ không khôi phục được và lần sau bạn làm lại
                      từ đầu.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button
                      variant="ghost"
                      onClick={() => setConfirmDiscard(false)}
                    >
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
            <div className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Trophy className="h-3.5 w-3.5 text-success" />
              Đã làm {test.myAttempts} lần
              {test.bestResult ? ` · Tốt nhất ${test.bestResult}` : ""}
            </div>
          ) : (
            <div className="mt-3 text-xs text-muted-foreground">
              Chưa làm bao giờ
            </div>
          )}

          <div className="mt-auto pt-4" onClick={(e) => e.stopPropagation()}>
            {onStart ? (
              draft ? (
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    onClick={() =>
                      onStart(draft.mode === "exam" ? "exam" : "practice")
                    }
                  >
                    Làm mới
                  </Button>
                  <Button onClick={resume}>
                    <Play className="mr-1.5 h-4 w-4" /> Làm tiếp
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={() => onStart("exam")}>
                    <Play className="mr-1.5 h-4 w-4" /> Thi thử
                  </Button>
                  <Button onClick={() => onStart("practice")}>
                    <BookOpen className="mr-1.5 h-4 w-4" /> Luyện tập
                  </Button>
                </div>
              )
            ) : (
              <div className="flex justify-end border-t pt-3 text-xs font-medium text-primary">
                {draft ? (
                  <button
                    type="button"
                    onClick={resume}
                    className="flex cursor-pointer items-center gap-1 rounded-full bg-primary px-3 py-1 text-primary-foreground transition hover:opacity-90"
                  >
                    <span>Làm tiếp</span>
                    <Play className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onClick}
                    className="flex cursor-pointer items-center gap-1"
                  >
                    <span>Bắt đầu</span>
                    <Play className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
