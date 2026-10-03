"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError, fetchApi } from "@/lib/api";
import { cn } from "@/lib/utils";

type Recreate = "none" | "parts" | "skills";
type ReleaseResult = {
  released: number;
  moved: number;
  kept: number;
  keptIn: string[];
  created: { id: string; title: string }[];
};

const OPTIONS: { value: Recreate; label: string; hint: string }[] = [
  { value: "parts", label: "Tạo lại thành đề luyện theo Part", hint: "Mỗi Part một đề luyện (bản nháp)." },
  { value: "skills", label: "Tạo lại thành Mini Nghe + Mini Đọc", hint: "Hai đề luyện một kỹ năng (bản nháp)." },
  { value: "none", label: "Chỉ chuyển câu sang kho luyện", hint: "Câu dùng cho bài luyện điểm yếu và đề luyện sau này." },
];

/**
 * Công bố đề đo đã lưu trữ (content-svc POST /tests/:id/release): câu không còn trong đề đo nào khác sang kho luyện,
 * tùy chọn tạo lại thành đề luyện. Không tạo lại Full test vì Full test luôn là đề đo.
 */
export function ReleaseDialog({
  testId,
  open,
  onOpenChange,
  onDone,
}: {
  testId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [recreate, setRecreate] = useState<Recreate>("parts");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReleaseResult | null>(null);

  const send = async () => {
    setBusy(true);
    try {
      const res: ReleaseResult = await fetchApi(`/content-svc/tests/${testId}/release`, {
        method: "POST",
        body: JSON.stringify(recreate === "none" ? {} : { recreate }),
      });
      setResult(res);
      onDone();
    } catch (e) {
      toast.error("Không công bố được đề", { description: (e as ApiError).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setResult(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Công bố đề cũ thành câu luyện</DialogTitle>
          <DialogDescription>
            Như ETS phát hành đề cũ: câu của đề không còn nằm trong đề đo nào khác chuyển sang kho luyện, học viên luyện
            được. Câu còn trong đề đo khác giữ ở kho đề.
          </DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="flex flex-col gap-2 text-sm">
            <p>
              Đã chuyển <b>{result.moved}</b> câu sang kho luyện.
              {result.kept > 0 &&
                ` ${result.kept} câu giữ ở kho đề vì còn nằm trong: ${result.keptIn.join(", ")}.`}
            </p>
            {result.created.length > 0 && (
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground">Đề luyện mới (bản nháp, xem rồi publish):</span>
                {result.created.map((t) => (
                  <Link key={t.id} href={`/dashboard/content/tests/${t.id}`} className="underline">
                    {t.title}
                  </Link>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div role="radiogroup" className="flex flex-col gap-2">
            {OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={recreate === o.value}
                onClick={() => setRecreate(o.value)}
                className={cn(
                  "flex cursor-pointer flex-col rounded-lg border px-3 py-2 text-left text-sm",
                  recreate === o.value ? "border-primary bg-primary/5" : "hover:bg-muted/40",
                )}
              >
                <span className="font-medium">{o.label}</span>
                <span className="text-xs text-muted-foreground">{o.hint}</span>
              </button>
            ))}
          </div>
        )}
        <DialogFooter>
          {result ? (
            <Button onClick={() => onOpenChange(false)}>Đóng</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Hủy
              </Button>
              <Button disabled={busy} onClick={send}>
                {busy && <Loader2 className="animate-spin" />}
                Công bố
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
