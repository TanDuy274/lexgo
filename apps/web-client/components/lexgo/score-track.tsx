import { cn } from "@/lib/utils";

const MIN = 10;
const MAX = 990;

function pct(v: number) {
  return Math.min(100, Math.max(0, ((v - MIN) / (MAX - MIN)) * 100));
}

/**
 * Thanh điểm TOEIC 10–990: đoạn đặc = điểm dự đoán, đoạn sọc = phần còn thiếu,
 * vạch đứng = mục tiêu. Không có điểm dự đoán thì chỉ hiện mốc mục tiêu.
 */
export function ScoreTrack({
  current,
  target,
  className,
}: {
  current?: number | null;
  target: number;
  className?: string;
}) {
  const t = pct(target);
  const c = current != null ? pct(current) : null;
  // Hai nhãn quá gần nhau thì đẩy sang hai phía để không đè lên nhau
  const close = c != null && Math.abs(t - c) < 14;

  const labelShift = (p: number, side?: "left" | "right") => {
    if (side === "left") return "-100%";
    if (side === "right") return "0%";
    if (p < 6) return "0%";
    if (p > 94) return "-100%";
    return "-50%";
  };

  return (
    <div
      className={cn("flex flex-col gap-2", className)}
      role="img"
      aria-label={
        current != null
          ? `Điểm dự đoán ${current}, mục tiêu ${target}, thang 10 đến 990`
          : `Mục tiêu ${target}, thang 10 đến 990`
      }
    >
      <div className="relative h-3 rounded-full bg-card shadow-[inset_0_0_0_1px_var(--border)]">
        {c != null && (
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-primary"
            style={{ width: `${c}%` }}
          />
        )}
        {c != null && t > c && (
          <div
            className="absolute inset-y-0"
            style={{
              left: `${c}%`,
              width: `${t - c}%`,
              background:
                "repeating-linear-gradient(135deg, color-mix(in oklch, var(--secondary) 55%, transparent) 0 4px, transparent 4px 8px)",
            }}
          />
        )}
        <div
          className="absolute -top-1.5 h-6 w-1 -translate-x-1/2 rounded-sm bg-foreground"
          style={{ left: `${t}%` }}
        />
      </div>
      <div className="relative h-9 text-xs">
        {/* Ẩn nhãn 10 / 990 khi nhãn điểm nằm sát mép, tránh đè chữ */}
        {Math.min(t, c ?? 100) > 10 && (
          <span className="absolute left-0 text-muted-foreground">{MIN}</span>
        )}
        {Math.max(t, c ?? 0) < 90 && (
          <span className="absolute right-0 text-muted-foreground">{MAX}</span>
        )}
        {c != null && current != null && (
          <Label
            left={c}
            shift={labelShift(
              c,
              close && c <= t ? "left" : close ? "right" : undefined,
            )}
            value={current}
            caption="Dự đoán"
          />
        )}
        <Label
          left={t}
          shift={labelShift(
            t,
            close && c != null && c <= t ? "right" : close ? "left" : undefined,
          )}
          value={target}
          caption="Mục tiêu"
        />
      </div>
    </div>
  );
}

function Label({
  left,
  shift,
  value,
  caption,
}: {
  left: number;
  shift: string;
  value: number;
  caption: string;
}) {
  return (
    <span
      className="absolute flex flex-col items-center text-center"
      style={{ left: `${left}%`, transform: `translateX(${shift})` }}
    >
      <b className="text-sm tabular-nums">{value}</b>
      <span className="text-muted-foreground">{caption}</span>
    </span>
  );
}
