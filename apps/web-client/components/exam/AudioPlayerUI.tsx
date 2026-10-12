import { useState } from "react";
import { Play, Pause, ChevronRight, RotateCcw, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** Các mức tốc độ nghe để chọn trong danh sách thả xuống */
export const RATES = [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4];

export function AudioPlayerUI({
  playing,
  togglePlay,
  title,
  durationStr,
  timeRef,
  progressRef,
  onAudioEnded,
  showSkipButton = true,
  onSeek,
  onSkip,
  rate,
  onRateChange,
}: {
  playing: boolean;
  togglePlay: () => void;
  title: string;
  durationStr: string;
  timeRef: React.RefObject<HTMLSpanElement | null>;
  progressRef: React.RefObject<HTMLDivElement | null>;
  onAudioEnded?: () => void;
  showSkipButton?: boolean;
  onSeek?: (percentage: number) => void;
  /** Tua tiến / lùi (giây, âm = lùi): có thì hiện hai nút tua 5 giây */
  onSkip?: (seconds: number) => void;
  /** Tốc độ phát hiện tại + đổi tốc độ: có thì hiện nút tốc độ */
  rate?: number;
  onRateChange?: (rate: number) => void;
}) {
  const [rateOpen, setRateOpen] = useState(false);
  return (
    <div className="mb-4 flex items-center gap-3 rounded-xl border bg-muted/40 p-3">
      {/* Lùi · phát / dừng · tiến nằm sát nhau */}
      <div className="flex shrink-0 items-center gap-1">
        {onSkip && (
          <button
            type="button"
            onClick={() => onSkip(-5)}
            title="Lùi 5 giây"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
        <button
          onClick={togglePlay}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-linear-to-br from-primary to-secondary text-primary-foreground shadow-md transition hover:scale-105"
        >
          {playing ? (
            <Pause className="h-5 w-5" />
          ) : (
            <Play className="ml-0.5 h-5 w-5" />
          )}
        </button>
        {onSkip && (
          <button
            type="button"
            onClick={() => onSkip(5)}
            title="Tiến 5 giây"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <RotateCw className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
          <span>{title}</span>
          <span ref={timeRef} className="tabular-nums">
            0:00 / {durationStr}
          </span>
        </div>
        <div
          className="h-2 w-full overflow-hidden rounded-full bg-primary/20 cursor-pointer"
          onClick={(e) => {
            if (onSeek) {
              const rect = e.currentTarget.getBoundingClientRect();
              const percent = Math.max(
                0,
                Math.min(1, (e.clientX - rect.left) / rect.width),
              );
              onSeek(percent);
            }
          }}
        >
          <div
            ref={progressRef}
            className="h-full rounded-full bg-linear-to-r from-primary to-secondary transition-all"
            style={{ width: "0%" }}
          />
        </div>
      </div>
      {rate !== undefined && onRateChange && (
        <Popover open={rateOpen} onOpenChange={setRateOpen}>
          <PopoverTrigger
            title="Tốc độ phát"
            className="h-8 min-w-11 shrink-0 cursor-pointer rounded-full border px-2 text-xs font-semibold tabular-nums text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            {rate}x
          </PopoverTrigger>
          <PopoverContent
            align="end"
            side="bottom"
            className="w-24 gap-0.5 p-1"
          >
            {RATES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  onRateChange(r);
                  setRateOpen(false);
                }}
                className={cn(
                  "w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-sm tabular-nums transition",
                  r === rate
                    ? "bg-primary/10 font-semibold text-primary"
                    : "hover:bg-muted",
                )}
              >
                {r}x
                {r === 1 && (
                  <span className="ml-1 text-[10px] text-muted-foreground">
                    chuẩn
                  </span>
                )}
              </button>
            ))}
          </PopoverContent>
        </Popover>
      )}
      {showSkipButton && onAudioEnded && (
        <Button
          variant="ghost"
          size="icon"
          onClick={onAudioEnded}
          title="Bỏ qua audio"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}
