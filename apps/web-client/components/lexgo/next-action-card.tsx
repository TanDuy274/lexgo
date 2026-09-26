import Link from "next/link";
import { Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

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
}) {
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-6">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
            <Sparkles className="size-4 text-secondary" />
            Gợi ý của AI
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-2xl font-bold">{title}</h3>
            {tag && <Badge variant="outline">{tag}</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">{reason}</p>
        </div>
        <div className="flex flex-col items-stretch gap-1">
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
