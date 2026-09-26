"use client";

import Link from "next/link";
import { Check, Flame } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { DayState, StreakInfo } from "@/lib/streak";
import { cn } from "@/lib/utils";

const DAY_TITLE: Record<DayState, string> = {
  streak: "Trong chuỗi hiện tại",
  done: "Đã học",
  today: "Hôm nay, chưa học",
  missed: "Bỏ lỡ",
  future: "Sắp tới",
};

function message(s: StreakInfo) {
  if (s.todayDone)
    return `Đã giữ chuỗi hôm nay. Mai quay lại để lên ${s.current + 1} ngày.`;
  if (s.current > 0)
    return `Hôm nay bạn chưa học. Làm 1 bài để giữ chuỗi ${s.current} ngày.`;
  if (s.best > 0) return "Chuỗi đã ngắt. Làm 1 bài hôm nay để bắt đầu lại.";
  return "Làm 1 bài hôm nay để bắt đầu chuỗi ngày học đầu tiên.";
}

/**
 * Chuỗi ngày học: số ngày, 7 ô tuần này, lời nhắc giữ chuỗi, kỷ lục.
 * data: undefined = đang tải, null = không tải được.
 */
export function StreakCard({
  data,
  practiceHref,
}: {
  data: StreakInfo | null | undefined;
  /** Bài luyện mở từ nút "Luyện ngay" (thường là gợi ý của AI). */
  practiceHref: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-bold">Chuỗi ngày học</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {data === undefined ? (
          <div
            className="flex flex-col gap-4"
            aria-busy="true"
            aria-label="Đang tải"
          >
            <Skeleton className="h-12 w-40" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : data === null ? (
          <p className="text-sm text-muted-foreground">
            Chưa tải được lịch sử học. Thử tải lại trang sau ít phút.
          </p>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  "grid size-12 shrink-0 place-items-center rounded-lg bg-muted",
                  data.current > 0 ? "text-secondary" : "text-muted-foreground",
                )}
              >
                <Flame className="size-6" />
              </span>
              <div className="flex items-baseline gap-2">
                <span className="font-display text-5xl leading-14 font-bold tabular-nums">
                  {data.current}
                </span>
                <span className="text-sm font-semibold text-muted-foreground">
                  ngày liên tục
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <ol aria-label="Tuần này" className="grid grid-cols-7 gap-1.5">
                {data.week.map((d, i) => (
                  <li
                    key={d.label}
                    className="relative flex flex-col items-center gap-1.5"
                  >
                    {/* Thanh nối các ngày liền nhau trong chuỗi */}
                    {d.state === "streak" &&
                      data.week[i + 1]?.state === "streak" && (
                        <span
                          aria-hidden
                          className="absolute top-3.5 left-1/2 h-2 w-[calc(100%+0.375rem)] bg-streak"
                        />
                      )}
                    <span
                      title={DAY_TITLE[d.state]}
                      aria-label={`${d.label}: ${DAY_TITLE[d.state]}`}
                      className={cn(
                        "relative z-10 grid aspect-square w-full max-w-9 place-items-center rounded-lg",
                        d.state === "streak" &&
                          "bg-streak text-streak-foreground",
                        d.state === "done" &&
                          "border-[1.5px] border-primary/45 bg-card text-primary",
                        d.state === "today" &&
                          "border-2 border-dashed border-streak bg-card",
                        d.state === "missed" && "bg-muted",
                        d.state === "future" && "border border-border bg-card",
                      )}
                    >
                      {(d.state === "streak" || d.state === "done") && (
                        <Check className="size-4" />
                      )}
                      {d.state === "missed" && (
                        <span className="h-0.5 w-2.5 rounded-full bg-muted-foreground/50" />
                      )}
                    </span>
                    <span
                      className={cn(
                        "text-xs",
                        d.isToday
                          ? "font-extrabold text-foreground"
                          : "font-semibold text-muted-foreground",
                      )}
                    >
                      {d.label}
                    </span>
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap gap-3 text-xs font-semibold text-muted-foreground">
                <Legend swatch="bg-streak">Trong chuỗi</Legend>
                <Legend swatch="border-[1.5px] border-primary/45">
                  Đã học
                </Legend>
                <Legend swatch="bg-muted">Bỏ lỡ</Legend>
              </div>
            </div>

            <div className="flex flex-col items-start gap-2.5 rounded-lg bg-muted px-4 py-3">
              <p className="text-sm">{message(data)}</p>
              {!data.todayDone && (
                <Button
                  render={<Link href={practiceHref} />}
                  nativeButton={false}
                >
                  Luyện ngay 10 câu
                </Button>
              )}
            </div>

            {data.best > 0 && (
              <span className="text-xs font-semibold text-muted-foreground">
                Kỷ lục của bạn: {data.best} ngày
              </span>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Legend({
  swatch,
  children,
}: {
  swatch: string;
  children: React.ReactNode;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("size-2.5 rounded-[3px]", swatch)} />
      {children}
    </span>
  );
}
