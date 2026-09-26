import { cn } from "@/lib/utils";

/*
 * Logo Lexgo: hạc giấy chữ L.
 * Cổ + đầu hạc là nét dọc của L, thân + đuôi là nét ngang, hai cánh gấp chếch lên ("go").
 * Màu thương hiệu cố định (không đổi theo theme): thân trắng/navy, cánh aqua/teal hai tông.
 */
const TONES = {
  // Trên nền tối (sidebar, ô navy)
  dark: { body: "#f4f8fb", wing: "#5cbdb9", wingBack: "#3f9c99" },
  // Trên nền sáng
  light: { body: "#0c2340", wing: "#2d8a9e", wingBack: "#1f6d7d" },
} as const;

type Tone = keyof typeof TONES;

export function LogoMark({
  tone = "dark",
  className,
  title,
}: {
  tone?: Tone;
  className?: string;
  /** Có title thì đọc được bằng trình đọc màn hình; không có thì ẩn (trang trí). */
  title?: string;
}) {
  const c = TONES[tone];
  return (
    <svg
      viewBox="0 0 48 48"
      className={cn("size-8 shrink-0", className)}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <g transform="translate(0 2)">
        <polygon points="17,33 26,33 22,3" fill={c.wingBack} />
        <polygon points="18,34 32,34 42,6" fill={c.wing} />
        <path
          d="M5 21 L10.5 8.5 L15.5 11.5 L16.5 34 L31 34 L45 21 L37.5 40 L10 40 L11.5 16 Z"
          fill={c.body}
          stroke={c.body}
          strokeWidth={1}
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

/** Logo chữ: hạc đứng ở vị trí chữ L + "exgo". Dùng cho trang đăng nhập, slide. */
export function LogoWordmark({
  tone = "light",
  className,
}: {
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn("inline-flex items-end gap-px", className)}
      role="img"
      aria-label="Lexgo"
    >
      <LogoMark tone={tone} className="size-[1.25em]" />
      <span
        aria-hidden
        className={cn(
          "mb-[0.12em] font-display leading-none font-bold tracking-[-0.03em]",
          tone === "dark" ? "text-[#f4f8fb]" : "text-[#0c2340]",
        )}
      >
        exgo
      </span>
    </span>
  );
}
