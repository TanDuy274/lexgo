import { Play, Pause, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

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
}) {
  return (
    <div className="mb-4 flex items-center gap-3 rounded-xl border bg-muted/40 p-3">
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
