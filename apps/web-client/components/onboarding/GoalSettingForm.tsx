"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Mục tiêu thi, một màn hình (artboard GoalV2). Chỉ hỏi những gì hệ thống dùng: điểm mục tiêu, ngày thi,
 * số phút mỗi ngày (lập lộ trình) và ngày học trong tuần. Đổi điểm / ngày thi → user-svc phát
 * exam_goal.created → ai-svc lập lại lộ trình; đổi số phút / ngày học thì không.
 */

const SCORES = [500, 600, 650, 700, 750, 800, 850, 900];
const MINUTES = [15, 30, 45, 60];
const DAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

type Goal = {
  targetScore?: string | null;
  targetDate?: string | null;
  dailyMinutes?: number | null;
  studyDays?: string[] | null;
};

type Saved = { replanned: boolean } | null;

export function GoalSettingForm() {
  const [loaded, setLoaded] = useState(false);
  const [initial, setInitial] = useState<{
    score: number | null;
    date: string;
  }>({ score: null, date: "" });
  const [score, setScore] = useState<number>(650);
  const [date, setDate] = useState("");
  const [noDate, setNoDate] = useState(false);
  const [minutes, setMinutes] = useState(30);
  const [days, setDays] = useState<string[]>(["T2", "T3", "T4", "T5", "T6"]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Saved>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch("/api/user-svc/exam-goals/1")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((g: Goal | null) => {
        const s = parseInt(g?.targetScore ?? "", 10) || null;
        const d = g?.targetDate ? String(g.targetDate).slice(0, 10) : "";
        if (s) setScore(s);
        setDate(d);
        setNoDate(!!s && !d);
        if (g?.dailyMinutes) setMinutes(g.dailyMinutes);
        if (g?.studyDays?.length) setDays(g.studyDays);
        setInitial({ score: s, date: d });
        setLoaded(true);
      });
  }, []);

  const finalDate = noDate ? "" : date;
  // Chỉ đổi điểm / ngày thi mới lập lại lộ trình (quy tắc của user-svc, hợp đồng adaptive-path §E)
  const willReplan =
    initial.score == null ||
    initial.score !== score ||
    initial.date !== finalDate;
  const valid = (noDate || !!date) && days.length > 0;

  const save = async () => {
    setSaving(true);
    setError("");
    setSaved(null);
    try {
      const res = await apiFetch("/api/user-svc/exam-goals", {
        method: "POST",
        body: JSON.stringify({
          examId: 1,
          targetScore: String(score),
          // Chưa có ngày thi thì để trống, không tự đặt ngày (bộ lập lộ trình mặc định 4 tuần)
          targetDate: finalDate ? new Date(finalDate).toISOString() : null,
          dailyMinutes: minutes,
          studyDays: days,
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setSaved({ replanned: willReplan });
      setInitial({ score, date: finalDate });
    } catch {
      setError("Chưa lưu được mục tiêu, thử lại sau.");
    } finally {
      setSaving(false);
    }
  };

  if (!loaded) {
    return (
      <Card>
        <CardContent
          className="flex flex-col gap-6"
          aria-busy="true"
          aria-label="Đang tải"
        >
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-2/3" />
        </CardContent>
      </Card>
    );
  }

  const scoreOptions = SCORES.includes(score)
    ? SCORES
    : [...SCORES, score].sort((a, b) => a - b);
  const minuteOptions = MINUTES.includes(minutes)
    ? MINUTES
    : [...MINUTES, minutes].sort((a, b) => a - b);

  return (
    <Card>
      <CardContent className="flex flex-col gap-8">
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 text-base font-bold">Điểm mục tiêu</legend>
          <div className="flex flex-wrap gap-2">
            {scoreOptions.map((v) => (
              <Chip
                key={v}
                on={v === score}
                onClick={() => setScore(v)}
                className="min-w-18"
              >
                {v}
              </Chip>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-8 sm:grid-cols-2 sm:gap-6">
          <div className="flex flex-col gap-2">
            <label htmlFor="exam-date" className="text-base font-bold">
              Ngày thi
            </label>
            <Input
              id="exam-date"
              type="date"
              value={date}
              disabled={noDate}
              onChange={(e) => setDate(e.target.value)}
              className="h-11"
            />
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={noDate}
                onChange={(e) => setNoDate(e.target.checked)}
                className="size-4 accent-primary"
              />
              Chưa có ngày thi
            </label>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-base font-bold">Mỗi ngày học</legend>
            <div className="flex flex-wrap gap-2">
              {minuteOptions.map((v) => (
                <Chip key={v} on={v === minutes} onClick={() => setMinutes(v)}>
                  {v} phút
                </Chip>
              ))}
            </div>
          </fieldset>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-base font-bold">
            Ngày học trong tuần
          </legend>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d) => (
              <Chip
                key={d}
                on={days.includes(d)}
                onClick={() =>
                  setDays((xs) =>
                    xs.includes(d) ? xs.filter((x) => x !== d) : [...xs, d],
                  )
                }
                className="min-w-13"
              >
                {d}
              </Chip>
            ))}
          </div>
          {days.length === 0 && (
            <p className="text-sm text-destructive">Chọn ít nhất một ngày.</p>
          )}
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-6">
          <p className="text-sm text-muted-foreground" role="status">
            {error ? (
              <span className="text-destructive">{error}</span>
            ) : saved ? (
              saved.replanned ? (
                <>
                  Đã lưu. Lộ trình đang được lập lại theo mục tiêu mới (khoảng
                  20 giây),{" "}
                  <Link
                    href="/journey"
                    className="font-semibold text-primary hover:underline"
                  >
                    xem Lộ trình học
                  </Link>
                  .
                </>
              ) : (
                "Đã lưu. Lộ trình giữ nguyên vì điểm và ngày thi không đổi."
              )
            ) : willReplan ? (
              "Đổi điểm hoặc ngày thi sẽ lập lại lộ trình (khoảng 20 giây)."
            ) : (
              "Đổi số phút hay ngày học không làm thay đổi lộ trình đang học."
            )}
          </p>
          <Button size="lg" onClick={save} disabled={!valid || saving}>
            {saving && <Loader2 className="animate-spin" />}
            Lưu mục tiêu
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Chip({
  on,
  onClick,
  className,
  children,
}: {
  on: boolean;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "h-11 cursor-pointer rounded-lg px-3.5 text-sm font-semibold transition-colors",
        on
          ? "border-2 border-primary bg-primary text-primary-foreground"
          : "border bg-card text-foreground hover:bg-muted",
        className,
      )}
    >
      {children}
    </button>
  );
}
