"use client";

import { useEffect, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, Calendar, Target, Brain, ArrowRight, Zap, AlertCircle, CheckCircle2, MoreVertical } from "lucide-react";
import { apiFetch } from "@/lib/api";
import Link from "next/link";
import { format } from "date-fns";
import { vi } from "date-fns/locale";
import { useRouter } from "next/navigation";

export default function JourneyPage() {
  const [loading, setLoading] = useState(true);
  const [timeline, setTimeline] = useState<any[]>([]);
  const [learningPath, setLearningPath] = useState<any>(null);
  const [examGoal, setExamGoal] = useState<any>(null);
  const router = useRouter();

  useEffect(() => {
    async function fetchData() {
      try {
        const [timelineRes, pathRes, goalRes] = await Promise.all([
          apiFetch("/api/practice-svc/attempts/timeline"),
          apiFetch("/api/practice-svc/learning-paths/current"),
          apiFetch("/api/user-svc/exam-goals/1") // Assuming goal id 1 for now
        ]);

        if (timelineRes.ok) {
          const data = await timelineRes.json();
          setTimeline(data);
        }
        if (pathRes.ok) {
          const text = await pathRes.text();
          if (text) setLearningPath(JSON.parse(text));
        }
        if (goalRes.ok) {
          const data = await goalRes.json();
          setExamGoal(data);
        }
      } catch (err) {
        console.error("Failed to fetch journey data:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const targetScore = examGoal?.targetScore ? parseInt(examGoal.targetScore, 10) : null;

  // Xử lý current task từ learning path
  let currentTask: any = null;
  let currentModule: any = null;
  if (learningPath) {
    currentModule = learningPath.modules.find((m: any) => m.status === "in_progress") || learningPath.modules[0];
    if (currentModule) {
      // Task đang làm = task đầu tiên (theo thứ tự) chưa hoàn thành
      currentTask =
        [...(currentModule.tasks || [])]
          .sort((a: any, b: any) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))
          .find((t: any) => t.status !== "completed") || null;
    }
  }

  // Link mở đúng nội dung của task (reference_id trỏ tới test hoặc bộ từ vựng)
  const taskHref = (task: any): string => {
    if (!task?.referenceId) return "/practice/full-test";
    switch (task.taskType) {
      case "mini_test":
      case "full_test":
      case "part_practice":
        return `/exam/${task.referenceId}`;
      case "vocab_practice":
        return "/library/vocab";
      default:
        return "/practice/full-test";
    }
  };

  const TASK_LABELS: Record<string, string> = {
    mini_test: "Làm Mini Test",
    full_test: "Làm Full Test",
    part_practice: "Luyện theo Part",
    vocab_practice: "Ôn từ vựng",
    lesson: "Bài học",
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-4 sm:p-6 lg:p-8">
      <div>
        <h1 className="font-display text-3xl font-bold">Hành trình học tập</h1>
        <p className="text-muted-foreground mt-1">
          Theo dõi tiến trình, rút kinh nghiệm từ lỗi sai và bám sát lộ trình mục tiêu.
        </p>
      </div>

      <div className="relative border-l-2 border-primary/20 pl-6 ml-4 space-y-10">
        
        {/* TƯƠNG LAI: MỤC TIÊU */}
        <div className="relative">
          <div className="absolute -left-[35px] top-1 h-6 w-6 rounded-full bg-primary/20 border-2 border-primary flex items-center justify-center">
            <Target className="h-3 w-3 text-primary" />
          </div>
          <Card className="border-0 shadow-sm bg-primary/5">
            <CardHeader className="pb-3">
              <div className="flex justify-between items-center">
                <CardTitle className="text-lg">
                  {targetScore ? `Mục tiêu: ${targetScore} điểm TOEIC` : "Chưa đặt mục tiêu điểm"}
                </CardTitle>
                <Badge variant="outline" className="bg-white/50">{examGoal?.targetDate ? format(new Date(examGoal.targetDate), "dd/MM/yyyy") : "Chưa xác định"}</Badge>
              </div>
            </CardHeader>
          </Card>
        </div>

        {/* HIỆN TẠI: ĐANG HỌC */}
        {currentModule && (
          <div className="relative">
            <div className="absolute -left-[35px] top-1 h-6 w-6 rounded-full bg-accent/20 border-2 border-accent flex items-center justify-center">
              <Zap className="h-3 w-3 text-accent" />
            </div>
            <Card className="border border-accent/20 shadow-md">
              <CardHeader className="pb-2">
                <Badge className="w-fit mb-2">Đang học</Badge>
                <CardTitle className="text-xl">{currentModule.title}</CardTitle>
                <CardDescription>{currentModule.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="rounded-lg bg-card border p-4 flex items-center justify-between">
                  <div>
                    <div className="font-medium text-sm flex items-center gap-2">
                      <Brain className="h-4 w-4 text-primary" />{" "}
                      {currentTask
                        ? `${TASK_LABELS[currentTask.taskType] || "Nhiệm vụ"}${currentTask.estimatedDurationMinutes ? ` · ~${currentTask.estimatedDurationMinutes} phút` : ""}`
                        : "Đã hoàn thành chặng này"}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">Gợi ý bởi AI dựa trên phân tích điểm yếu gần nhất của bạn.</div>
                  </div>
                  {currentTask && (
                    <Button size="sm" onClick={() => router.push(taskHref(currentTask))}>Luyện ngay</Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* QUÁ KHỨ: LỊCH SỬ KIỂM TRA & LỖI SAI */}
        {timeline.map((item, index) => (
          <div key={item.id} className="relative">
            <div className="absolute -left-[35px] top-1 h-6 w-6 rounded-full bg-muted border-2 border-border flex items-center justify-center">
              <CheckCircle2 className="h-3 w-3 text-muted-foreground" />
            </div>
            <Card className="border-0 shadow-sm opacity-90 hover:opacity-100 transition-opacity">
              <CardHeader className="pb-2">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> {format(new Date(item.date), "dd/MM/yyyy HH:mm", { locale: vi })}
                      </span>
                      <Badge variant="secondary" className="text-[10px] uppercase">
                        {item.mode === "full_test" ? "Thi thử" : item.mode === "mini_test" ? "Mini Test" : "Luyện tập"}
                      </Badge>
                    </div>
                    <CardTitle className="text-base">
                      Bài kiểm tra #{timeline.length - index}
                    </CardTitle>
                  </div>
                  <div className="flex flex-col items-end">
                    <div className="text-xl font-bold font-display text-primary">
                      {item.score} <span className="text-sm font-normal text-muted-foreground">điểm</span>
                    </div>
                    {item.hasPrev && (
                      <div className={`text-xs flex items-center font-medium mt-1 ${item.scoreDelta > 0 ? "text-green-500" : item.scoreDelta < 0 ? "text-destructive" : "text-muted-foreground"}`}>
                        {item.scoreDelta > 0 ? (
                          <>↑ Tăng {item.scoreDelta} điểm</>
                        ) : item.scoreDelta < 0 ? (
                          <>↓ Giảm {Math.abs(item.scoreDelta)} điểm</>
                        ) : (
                          <>- Không đổi</>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {item.mistakes && item.mistakes.length > 0 ? (
                  <div className="space-y-2 mt-2">
                    <div className="text-sm font-medium flex items-center gap-1.5 text-destructive">
                      <AlertCircle className="h-4 w-4" /> Vấn đề phát hiện
                    </div>
                    <div className="space-y-2 pl-5">
                      {item.mistakes.map((mistake: string, i: number) => (
                        <div key={i} className="text-sm bg-destructive/5 text-destructive p-2 rounded-md border border-destructive/10">
                          {mistake}
                        </div>
                      ))}
                    </div>
                    <Button 
                      variant="link" 
                      className="h-auto p-0 text-xs mt-2 pl-5"
                      onClick={() => router.push("/assessment")}
                    >
                      Luyện tập khắc phục lỗi này <ArrowRight className="h-3 w-3 ml-1" />
                    </Button>
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground mt-2">Hoàn thành tốt, không phát hiện lỗi sai nghiêm trọng.</div>
                )}
              </CardContent>
            </Card>
          </div>
        ))}
        {timeline.length === 0 && (
           <div className="text-center p-8 text-muted-foreground border rounded-lg border-dashed">
             Chưa có dữ liệu lịch sử bài kiểm tra. Hãy làm bài test để bắt đầu!
           </div>
        )}
      </div>
    </div>
  );
}
