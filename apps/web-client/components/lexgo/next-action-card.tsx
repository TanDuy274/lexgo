import Link from "next/link";
import { CraneIcon } from "@/components/lexgo/crane-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Thẻ "Học gì tiếp": một gợi ý của AI, lý do một dòng lấy từ số liệu thật,
 * một nút mở bài luyện. Chỉ dùng cho gợi ý thật từ hệ thống.
 */
export function NextActionCard({
  title,
  tag,
  reason,
  actionLabel,
  onAction,
  actionHref,
  whyHref,
  pending,
  stacked,
}: {
  title: string;
  tag?: string;
  reason: string;
  actionLabel: string;
  onAction?: () => void;
  actionHref?: string;
  /** Link "Vì sao là chủ đề này?" (thường mở AI Coach). */
  whyHref?: string;
  pending?: boolean;
  /** Nút nằm dưới nội dung (card nửa cột); mặc định nút nằm bên phải. */
  stacked?: boolean;
}) {
  return (
    <Card>
      <CardContent
        className={cn("flex flex-wrap gap-6", stacked ? "flex-col gap-4" : "items-center")}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
            <CraneIcon className="size-4 text-secondary" />
            Gợi ý của AI
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-2xl font-bold">{title}</h3>
            {tag && <Badge variant="outline">{tag}</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">{reason}</p>
        </div>
        <div
          className={cn(
            "flex gap-1",
            stacked ? "flex-wrap items-center gap-2 pt-2" : "flex-col items-stretch",
          )}
        >
          {actionHref ? (
            <Button size="lg" render={<Link href={actionHref} />} nativeButton={false}>
              {actionLabel}
            </Button>
          ) : (
            <Button size="lg" onClick={onAction} disabled={pending}>
              {pending ? "Đang tạo bài…" : actionLabel}
            </Button>
          )}
          {whyHref && (
            <Button variant="link" render={<Link href={whyHref} />} nativeButton={false}>
              Vì sao là chủ đề này?
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
