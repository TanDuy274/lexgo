"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";

const BARS = 72;
const PEAK_SECONDS = 0.1; // mỗi giá trị peaks = 100ms

/**
 * Dạng sóng của đoạn audio [start, end] (cả bài ở Nghe full, một câu ở Nghe chép / check), phần đã
 * phát tô màu chính. Bấm vào sóng trả về mốc thời gian (giây, tính từ đầu file) tương ứng.
 */
export function Waveform({
  peaks,
  start,
  end,
  time,
  onSeek,
}: {
  peaks: number[];
  start: number;
  end: number;
  time: number;
  onSeek?: (t: number) => void;
}) {
  const span = Math.max(0.1, end - start);
  const bars = useMemo(() => {
    const at = (t: number) => {
      // Nội suy tuyến tính: câu ngắn chỉ có vài chục giá trị peaks cho 72 cột
      const x = t / PEAK_SECONDS - 0.5;
      const i = Math.max(0, Math.min(peaks.length - 1, Math.floor(x)));
      const j = Math.min(peaks.length - 1, i + 1);
      const f = Math.min(1, Math.max(0, x - i));
      return (peaks[i] ?? 0) * (1 - f) + (peaks[j] ?? 0) * f;
    };
    return Array.from({ length: BARS }, (_, b) => {
      const t0 = start + (b / BARS) * span;
      const t1 = start + ((b + 1) / BARS) * span;
      // Khung dài (cả bài): mỗi cột gom nhiều giá trị → lấy đỉnh; khung ngắn: nội suy giữa cột
      const lo = Math.floor(t0 / PEAK_SECONDS);
      const hi = Math.floor(t1 / PEAK_SECONDS);
      if (hi - lo >= 2) return Math.max(...peaks.slice(lo, hi));
      return at((t0 + t1) / 2);
    });
  }, [peaks, start, span]);

  return (
    <div
      role="slider"
      aria-label="Vị trí audio"
      aria-valuemin={0}
      aria-valuemax={Math.round(span)}
      aria-valuenow={Math.round(Math.max(0, time - start))}
      tabIndex={-1}
      className={cn(
        "flex h-20 items-center gap-px rounded-xl bg-muted/50 px-3 sm:h-24 sm:gap-0.75 sm:px-4",
        onSeek && "cursor-pointer",
      )}
      onClick={(e) => {
        if (!onSeek) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
        onSeek(start + ratio * span);
      }}
    >
      {bars.map((v, i) => {
        const played = start + ((i + 0.5) / BARS) * span <= time;
        return (
          <span
            key={i}
            className={cn(
              "flex-1 rounded-full transition-colors",
              played ? "bg-primary" : "bg-muted-foreground/20",
            )}
            style={{ height: `${Math.max(8, Math.round(v * 100))}%` }}
          />
        );
      })}
    </div>
  );
}
