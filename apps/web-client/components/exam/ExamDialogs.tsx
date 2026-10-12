"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

export function ExamDialogs({
  confirmExit,
  setConfirmExit,
  onExit,
  confirmSubmit,
  setConfirmSubmit,
  answeredCount,
  total,
  onSubmit,
  isSubmitting = false,
}: {
  confirmExit: boolean;
  setConfirmExit: (open: boolean) => void;
  /** Thoát bài làm (quay lại nơi đã vào) */
  onExit: () => void;
  confirmSubmit: boolean;
  setConfirmSubmit: (open: boolean) => void;
  answeredCount: number;
  total: number;
  onSubmit?: () => void;
  isSubmitting?: boolean;
}) {
  const router = useRouter();

  return (
    <>
      {/* Exit confirm */}
      <Dialog open={confirmExit} onOpenChange={setConfirmExit}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Thoát khỏi bài làm?</DialogTitle>
            <DialogDescription>
              Các câu bạn đã làm được lưu trên trình duyệt này, vào lại đề để làm tiếp. Bạn có chắc muốn thoát?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmExit(false)}>
              Ở lại
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmExit(false);
                onExit();
              }}
            >
              Thoát
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Submit confirm */}
      <Dialog open={confirmSubmit} onOpenChange={setConfirmSubmit}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Nộp bài?</DialogTitle>
            <DialogDescription>
              Bạn đã làm {answeredCount}/{total} câu.{" "}
              {answeredCount < total &&
                `Còn ${total - answeredCount} câu chưa trả lời.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmSubmit(false)}>
              Tiếp tục làm
            </Button>
            <Button
              disabled={isSubmitting}
              onClick={() => {
                if (onSubmit) {
                  onSubmit();
                } else {
                  setConfirmSubmit(false);
                  router.push("/analytics");
                }
              }}
            >
              {isSubmitting ? "Đang nộp..." : "Nộp bài"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
