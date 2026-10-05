"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { nf } from "./data";

/**
 * Biểu đồ nhỏ của trang Tổng quan, vẽ bằng SVG theo kích thước thật của khung (không kéo giãn viewBox,
 * nên nét 2px và chấm tròn giữ đúng hình). Màu chuỗi: --viz-1 / --viz-2; lưới: --viz-grid; chữ dùng token chữ.
 */

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Trục y tròn số: 0 → max với 3–5 vạch bước 1 / 2 / 5 × 10^k; dữ liệu đếm nên bước nhỏ nhất là 1 */
function niceTicks(max: number, target = 4) {
  if (max <= 0) return [0, 1];
  const raw = max / target;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw);
  const top = Math.max(step, Math.ceil(max / step) * step);
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

// ---------- Mức tăng / giảm so với kỳ trước ----------

/**
 * `unit: "pct"` so sánh tương đối (+12%), `"pp"` so sánh điểm phần trăm (tỉ lệ đúng).
 * Kỳ trước bằng 0 / chưa có số thì không có gì để so (+N hay +100% đều gây hiểu nhầm): ghi rõ là chưa có.
 * Mũi tên + chữ mang nghĩa, màu chỉ bổ sung.
 */
export function Delta({
  current,
  previous,
  unit = "pct",
  period,
}: {
  current: number | null | undefined;
  previous: number | null | undefined;
  unit?: "pct" | "pp";
  period: string;
}) {
  if (current == null) return null;
  if (previous == null || (unit === "pct" && previous === 0))
    return (
      <span className="text-xs text-muted-foreground" title={`Không có số liệu ${period} để so sánh`}>
        Chưa có số liệu kỳ trước
      </span>
    );
  let text: string;
  let diff: number;
  if (unit === "pp") {
    diff = current - previous;
    text = `${diff > 0 ? "+" : ""}${nf(diff, 1)} điểm %`;
  } else {
    diff = ((current - previous) / previous) * 100;
    text = `${diff > 0 ? "+" : ""}${nf(diff, Math.abs(diff) < 10 ? 1 : 0)}%`;
  }
  const flat = Math.abs(diff) < 0.05;
  const Icon = flat ? Minus : diff > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-xs">
      <span
        className={cn(
          "inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold",
          flat
            ? "bg-muted text-muted-foreground"
            : diff > 0
              ? "bg-success/12 text-[oklch(0.45_0.12_155)]"
              : "bg-destructive/10 text-destructive",
        )}
      >
        <Icon className="size-3.5" aria-hidden />
        {text}
      </span>
      <span className="text-muted-foreground">so với {period}</span>
    </span>
  );
}

// ---------- Sparkline ----------

/**
 * Xu hướng trong ô số: một đường 2px + nền mờ, chấm ở điểm cuối. Giá trị null là ngày không có dữ liệu (đường đứt).
 * Có `labels` + `describe` thì rê chuột / phím ← → hiện vạch dọc và tooltip "ngày · số liệu" của điểm gần nhất.
 */
export function Sparkline({
  values,
  label,
  labels,
  describe,
  height = 36,
}: {
  values: (number | null)[];
  label: string;
  /** Nhãn từng điểm (vd. ngày), cùng độ dài với `values` */
  labels?: string[];
  /** Dòng số liệu của điểm thứ i trong tooltip */
  describe?: (i: number) => string;
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const nums = values.filter((v): v is number => v != null);
  const max = Math.max(1, ...nums);
  const min = Math.min(0, ...nums);
  const pad = 5;
  const x = (i: number) => (values.length <= 1 ? width / 2 : pad + (i * (width - 2 * pad)) / (values.length - 1));
  const y = (v: number) => pad + (1 - (v - min) / (max - min || 1)) * (height - 2 * pad);
  const pts = values.map((v, i) => (v == null ? null : ([x(i), y(v)] as const)));
  const line = pts.reduce((d, p, i) => (p ? `${d}${d && pts[i - 1] ? "L" : "M"}${p[0]},${p[1]}` : d), "");
  const present = pts.filter(Boolean) as (readonly [number, number])[];
  const last = present.at(-1);
  const area =
    present.length > 1
      ? `M${present[0][0]},${height - pad}` + present.map(([px, py]) => `L${px},${py}`).join("") + `L${last![0]},${height - pad}Z`
      : "";
  const interactive = !!labels && !!describe && values.length > 1;
  const step = (width - 2 * pad) / Math.max(1, values.length - 1);
  const hover = active != null ? pts[active] : null;

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role={interactive ? "group" : "img"}
          aria-label={interactive ? `${label}. Dùng phím mũi tên để xem từng ngày.` : label}
          tabIndex={interactive ? 0 : undefined}
          className={cn(interactive && "cursor-crosshair rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50")}
          onPointerMove={
            interactive
              ? (e) => {
                  const rx = e.clientX - e.currentTarget.getBoundingClientRect().left - pad;
                  setActive(Math.min(values.length - 1, Math.max(0, Math.round(rx / step))));
                }
              : undefined
          }
          onPointerLeave={interactive ? () => setActive(null) : undefined}
          onBlur={interactive ? () => setActive(null) : undefined}
          onKeyDown={
            interactive
              ? (e) => {
                  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                  e.preventDefault();
                  const d = e.key === "ArrowLeft" ? -1 : 1;
                  setActive((a) => Math.min(values.length - 1, Math.max(0, (a ?? values.length) + d)));
                }
              : undefined
          }
        >
          <path d={area} className="fill-viz-1/10" />
          <path d={line} fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="stroke-viz-1" />
          {active != null && (
            <line x1={x(active)} x2={x(active)} y1={0} y2={height} strokeWidth={1} className="stroke-foreground/30" />
          )}
          {hover ? (
            <circle cx={hover[0]} cy={hover[1]} r={4} strokeWidth={2} className="fill-viz-1 stroke-card" />
          ) : (
            active == null && last && <circle cx={last[0]} cy={last[1]} r={4} strokeWidth={2} className="fill-viz-1 stroke-card" />
          )}
        </svg>
      )}
      {interactive && active != null && (
        <div
          role="status"
          className="pointer-events-none absolute bottom-full z-10 mb-1.5 -translate-x-1/2 rounded-lg border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap shadow-overlay"
          style={{ left: Math.min(Math.max(x(active), 70), width - 70) }}
        >
          <span className="text-muted-foreground">{labels![active]}</span>
          <b className="ml-2">{describe!(active)}</b>
        </div>
      )}
    </div>
  );
}

// ---------- Biểu đồ cột ----------

export type Column = {
  key: string;
  value: number;
  /** Tiêu đề tooltip (vd. ngày) */
  title: string;
  /** Nhãn dưới trục x; bỏ trống thì không ghi */
  tick?: string;
  /** Các dòng thêm trong tooltip (giá trị chính luôn đứng đầu) */
  rows?: { label: string; value: string }[];
};

/**
 * Cột một chuỗi, mọi cột cùng màu. Rê chuột / phím ← → để xem từng cột (tooltip), cột khác mờ đi.
 * `caps`: "all" ghi số trên mọi cột > 0 (ít cột), "max" chỉ ghi cột cao nhất.
 */
export function ColumnChart({
  data,
  unit,
  height = 180,
  caps = "max",
  label,
}: {
  data: Column[];
  unit: string;
  height?: number;
  caps?: "all" | "max" | "none";
  label: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const axisBand = 22;
  const top = 16;
  const ticks = niceTicks(Math.max(0, ...data.map((d) => d.value)));
  const yMax = ticks.at(-1)!;
  const left = Math.max(18, String(yMax).length * 7 + 8);
  const plotW = Math.max(0, width - left);
  const plotH = height - axisBand - top;
  const band = data.length ? plotW / data.length : 0;
  const colW = Math.max(2, Math.min(24, band - 2, band * 0.72));
  const y = (v: number) => top + plotH - (v / yMax) * plotH;
  const maxIdx = data.reduce((m, d, i) => (d.value > (data[m]?.value ?? -1) ? i : m), 0);
  // Nhãn trục x: giữ từ phải sang, bỏ nhãn cách nhãn đã giữ dưới 44px (màn hẹp không chồng chữ)
  const showTick = new Set<number>();
  for (let i = data.length - 1, lastX = Infinity; i >= 0; i--) {
    const cx = left + band * i + band / 2;
    if (data[i].tick && lastX - cx >= 44) {
      showTick.add(i);
      lastX = cx;
    }
  }

  const pick = (clientX: number, el: Element) => {
    const rx = clientX - el.getBoundingClientRect().left - left;
    const i = Math.floor(rx / band);
    setActive(i >= 0 && i < data.length ? i : null);
  };

  const cur = active != null ? data[active] : null;
  const tipLeft = active != null ? left + band * active + band / 2 : 0;

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="group"
          aria-label={`${label}. Dùng phím mũi tên để xem từng cột.`}
          tabIndex={0}
          className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            const step = e.key === "ArrowLeft" ? -1 : 1;
            setActive((a) => Math.min(data.length - 1, Math.max(0, (a ?? (step > 0 ? -1 : data.length)) + step)));
          }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={left} x2={width} y1={y(t)} y2={y(t)} strokeWidth={1} className={t === 0 ? "stroke-border" : "stroke-viz-grid"} />
              <text x={left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">
                {nf(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = left + band * i + band / 2;
            const h = Math.max(0, y(0) - y(d.value));
            const r = Math.min(4, h, colW / 2);
            const x0 = cx - colW / 2;
            const showCap = d.value > 0 && (caps === "all" || (caps === "max" && i === maxIdx));
            return (
              <g key={d.key} className={cn("transition-opacity", active != null && active !== i && "opacity-40")}>
                {h > 0 && (
                  <path
                    d={`M${x0},${y(0)}V${y(d.value) + r}Q${x0},${y(d.value)} ${x0 + r},${y(d.value)}H${x0 + colW - r}Q${x0 + colW},${y(d.value)} ${x0 + colW},${y(d.value) + r}V${y(0)}Z`}
                    className="fill-viz-1"
                  />
                )}
                {showCap && (
                  <text x={cx} y={y(d.value) - 5} textAnchor="middle" className="fill-foreground text-[11px] font-semibold">
                    {nf(d.value)}
                  </text>
                )}
                {d.tick && showTick.has(i) && (
                  <text x={i === data.length - 1 ? Math.min(cx, width - 1) : cx} y={height - 6} textAnchor={i === data.length - 1 ? "end" : "middle"} className="fill-muted-foreground text-[10px] tabular-nums">
                    {d.tick}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {cur && (
        <div
          role="status"
          className="pointer-events-none absolute top-0 z-10 min-w-36 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-xs shadow-overlay"
          style={{ left: Math.min(Math.max(tipLeft, 80), width - 80) }}
        >
          <div className="mb-1 text-muted-foreground">{cur.title}</div>
          <div className="flex items-baseline gap-1.5">
            <b className="text-base">{nf(cur.value)}</b>
            <span className="text-muted-foreground">{unit}</span>
          </div>
          {cur.rows?.map((r) => (
            <div key={r.label} className="flex justify-between gap-4">
              <span className="text-muted-foreground">{r.label}</span>
              <b className="tabular-nums">{r.value}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Thanh đo ----------

/** Thanh ngang 0–100%. `marker`: vạch ngưỡng (vd. 50% = yếu). Màu thanh do bên gọi chọn. */
export function Meter({
  value,
  className,
  marker,
  label,
}: {
  value: number;
  className?: string;
  marker?: number;
  label: string;
}) {
  return (
    <span className="relative block h-2 w-full rounded-full bg-muted" role="img" aria-label={label}>
      <span
        className={cn("block h-full rounded-full bg-viz-1 transition-[width] duration-500", className)}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
      {marker != null && (
        <span className="absolute -top-1 -bottom-1 w-px bg-foreground/40" style={{ left: `${marker}%` }} aria-hidden />
      )}
    </span>
  );
}

/** Chú giải: ô màu (hoặc vạch) + chữ token, không bao giờ tô màu chữ */
export function Legend({ items }: { items: { label: ReactNode; className: string; shape?: "box" | "line" }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((it, i) => (
        <li key={i} className="flex items-center gap-1.5">
          <span className={cn(it.shape === "line" ? "h-0.5 w-3 rounded-full" : "size-2.5 rounded-[3px]", it.className)} aria-hidden />
          {it.label}
        </li>
      ))}
    </ul>
  );
}
