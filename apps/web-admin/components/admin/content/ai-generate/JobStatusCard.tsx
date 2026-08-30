"use client";

import { Loader2, CheckCircle2, X, XCircle, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { JobStatus } from "./useAiGenerate";

interface JobStatusCardProps {
  jobId: string;
  jobStatus: JobStatus;
  createdQuestionIds: string[];
  onCancel: () => void;
  onReset: () => void;
  onViewResult: () => void;
  resultLabel?: string;
}

export function JobStatusCard({
  jobId,
  jobStatus,
  createdQuestionIds,
  onCancel,
  onReset,
  onViewResult,
  resultLabel = "Xem kết quả chờ duyệt",
}: JobStatusCardProps) {
  const isRunning = ["queued", "processing"].includes(jobStatus || "");
  const isFinished = ["done", "failed", "cancelled"].includes(jobStatus || "");

  return (
    <Card className="border-indigo-100 shadow-md">
      <CardHeader className="bg-indigo-50/50 pb-4">
        <CardTitle className="text-indigo-800 text-lg flex items-center gap-2">
          Trạng thái tác vụ
          {jobStatus === "done" && (
            <Badge className="bg-emerald-500">Hoàn thành</Badge>
          )}
          {jobStatus === "failed" && (
            <Badge variant="destructive">Thất bại</Badge>
          )}
          {jobStatus === "cancelled" && (
            <Badge variant="destructive" className="bg-slate-500">
              Đã hủy
            </Badge>
          )}
          {isRunning && (
            <Badge
              variant="outline"
              className="border-indigo-300 text-indigo-700 bg-indigo-50 animate-pulse"
            >
              Đang xử lý
            </Badge>
          )}
        </CardTitle>
        <CardDescription>
          ID: <code className="text-xs">{jobId}</code>
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-6">
        <div className="space-y-4">
          {/* Step 1: Queued */}
          <div className="flex items-center gap-3">
            <div
              className={`h-8 w-8 rounded-full flex items-center justify-center ${
                jobStatus === "queued"
                  ? "bg-indigo-100 text-indigo-600"
                  : "bg-indigo-600 text-white"
              }`}
            >
              {jobStatus === "queued" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
            </div>
            <div>
              <p className="font-medium text-sm">Đang xếp hàng</p>
              <p className="text-xs text-slate-500">Chờ worker nhận job</p>
            </div>
          </div>

          {/* Step 2: Processing */}
          <div className="flex items-center gap-3">
            <div
              className={`h-8 w-8 rounded-full flex items-center justify-center ${
                jobStatus === "queued"
                  ? "bg-slate-100 text-slate-400"
                  : jobStatus === "processing"
                    ? "bg-indigo-100 text-indigo-600"
                    : "bg-indigo-600 text-white"
              }`}
            >
              {jobStatus === "processing" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
            </div>
            <div>
              <p className="font-medium text-sm">Đang xử lý</p>
              <p className="text-xs text-slate-500">
                LLM đang sinh nội dung (có thể mất 10-30s)
              </p>
            </div>
          </div>

          {/* Step 3: Done */}
          <div className="flex items-center gap-3">
            <div
              className={`h-8 w-8 rounded-full flex items-center justify-center ${
                isRunning
                  ? "bg-slate-100 text-slate-400"
                  : jobStatus === "failed"
                    ? "bg-red-100 text-red-600"
                    : jobStatus === "cancelled"
                      ? "bg-slate-100 text-slate-600"
                      : "bg-emerald-100 text-emerald-600"
              }`}
            >
              {jobStatus === "failed" ? (
                <X className="h-5 w-5" />
              ) : jobStatus === "cancelled" ? (
                <XCircle className="h-5 w-5" />
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
            </div>
            <div>
              <p className="font-medium text-sm">Hoàn tất</p>
              <p className="text-xs text-slate-500">Lưu kết quả vào Database</p>
            </div>
          </div>
        </div>

        {/* Cancel button */}
        {isRunning && (
          <div className="pt-6 mt-6 border-t border-slate-100">
            <Button variant="destructive" onClick={onCancel} className="w-full">
              <XCircle className="h-4 w-4 mr-2" />
              Hủy tiến trình
            </Button>
          </div>
        )}

        {/* Done: show result count + buttons */}
        {jobStatus === "done" && createdQuestionIds.length > 0 && (
          <div className="mt-6 p-4 bg-emerald-50 rounded-lg border border-emerald-100">
            <p className="text-sm font-medium text-emerald-800 mb-3">
              Đã tạo thành công <strong>{createdQuestionIds.length}</strong> mục
              nội dung.
            </p>
            <Button
              onClick={onViewResult}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {resultLabel}
            </Button>
            <Button variant="outline" onClick={onReset} className="w-full mt-2">
              <RotateCcw className="h-4 w-4 mr-2" />
              Sinh tiếp
            </Button>
          </div>
        )}

        {/* Finished but not done */}
        {isFinished && jobStatus !== "done" && (
          <div className="pt-6 mt-6 border-t border-slate-100">
            <Button variant="outline" onClick={onReset} className="w-full">
              <RotateCcw className="h-4 w-4 mr-2" />
              Tạo tác vụ mới
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
