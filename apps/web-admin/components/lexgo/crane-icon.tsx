import type { SVGProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Hạc giấy đơn sắc: biểu tượng cho mọi chức năng AI.
 * Cùng hình với LogoMark nhưng dùng currentColor như icon lucide:
 * thân đậm, hai cánh nhạt dần để còn thấy mặt gấp ở cỡ 16px.
 */
export function CraneIcon({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
      {...props}
    >
      <g transform="translate(0 2)">
        <polygon points="17,33 26,33 22,3" fillOpacity={0.45} />
        <polygon points="18,34 32,34 42,6" fillOpacity={0.75} />
        <path
          d="M5 21 L10.5 8.5 L15.5 11.5 L16.5 34 L31 34 L45 21 L37.5 40 L10 40 L11.5 16 Z"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}
