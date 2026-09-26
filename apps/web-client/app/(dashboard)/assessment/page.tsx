"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  BrainCircuit,
  Loader2,
  TrendingUp,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";

export default function AssessmentPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    async function fetchData() {
      try {
        const res = await apiFetch("/api/practice-svc/attempts/analytics/dashboard");
        if (res.ok) {
          const data = await res.json();
          setAnalytics(data);
        }
      } catch (error) {
        console.error("Failed to fetch assessment data:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  const handleReview = async (topic: any) => {
    setGenerating(true);
    try {
      const payload = {
        type: topic.type || 'part', // Default to part
        topicId: topic.id,
        partId: topic.part ? parseInt(topic.part.replace('Part ', ''), 10) : undefined
      };
      
      const res = await apiFetch("/api/practice-svc/learning-paths/generate-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        // Redirect to review test page, passing job_id
        router.push(`/assessment/review?job_id=${data.job_id}`);
      } else {
        alert("Có lỗi xảy ra khi tạo bài ôn tập.");
        setGenerating(false);
      }
    } catch (error) {
      console.error("Review generation error:", error);
      alert("Có lỗi xảy ra khi tạo bài ôn tập.");
      setGenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (generating) {
    return (
      <div className="flex h-[80vh] flex-col items-center justify-center space-y-6 text-center">
        <div className="relative">
          <div className="absolute inset-0 animate-ping rounded-full bg-primary/20" />
          <div className="relative flex h-24 w-24 items-center justify-center rounded-full bg-primary/10 text-primary">
            <BrainCircuit className="h-12 w-12 animate-pulse" />
          </div>
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-display font-bold">
            Đang chuẩn bị bài ôn tập...
          </h2>
          <p className="text-muted-foreground max-w-md">
            AI đang phân tích và chọn lọc 10 câu hỏi sát với trình độ và điểm yếu của bạn nhất. Quá trình này có thể mất vài giây.
          </p>
        </div>
      </div>
    );
  }

  const weakTopics = analytics?.weakTopics || [];
  // Điểm mạnh = 2 Part có độ chính xác cao nhất (chỉ tính Part đã có dữ liệu)
  const strengths = [...(analytics?.skillData || [])]
    .filter((s: { score: number }) => s.score > 0)
    .sort((a: { score: number }, b: { score: number }) => b.score - a.score)
    .slice(0, 2);

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" render={<Link href="/" />} nativeButton={false}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-display font-bold">
            Đánh giá & Khuyến nghị
          </h1>
          <p className="text-muted-foreground">
            Dựa trên kết quả luyện tập gần đây của bạn
          </p>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="border-0 shadow-(--shadow-card)">
          <CardHeader>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-success" />
              <CardTitle>Điểm mạnh của bạn</CardTitle>
            </div>
            <CardDescription>Tiếp tục phát huy những phần này</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {strengths.length > 0 ? (
              strengths.map((s: { skill: string; score: number }) => (
                <div key={s.skill} className="flex items-center gap-3">
                  <Badge variant="outline" className="bg-success/10 text-success border-success/20">{s.skill}</Badge>
                  <div className="flex-1">
                    <Progress value={s.score} className="h-2" />
                  </div>
                  <span className="text-sm font-medium">{s.score}%</span>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">
                Chưa đủ dữ liệu. Hãy luyện thêm vài Part để hệ thống xác định điểm mạnh.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="border-0 shadow-(--shadow-card) bg-accent/5 border-accent/20">
          <CardHeader>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-accent" />
              <CardTitle>Mục tiêu tiếp theo</CardTitle>
            </div>
            <CardDescription>Cải thiện để đạt mức điểm cao hơn</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {weakTopics.length > 0
                ? `Ưu tiên khắc phục: ${weakTopics
                    .slice(0, 3)
                    .map((t: any) => `${t.name} (sai ${t.err}%)`)
                    .join(", ")}. Đây là các phần bạn đang mất điểm nhiều nhất.`
                : "Chưa đủ dữ liệu để đưa ra khuyến nghị. Hãy làm một bài mini test để hệ thống phân tích."}
            </p>
          </CardContent>
        </Card>
      </div>

      <h2 className="text-xl font-display font-bold mt-8 mb-4">
        Khuyến nghị ôn tập (10 câu / chủ đề)
      </h2>
      <div className="grid gap-4">
        {weakTopics.length > 0 ? (
          weakTopics.map((topic: any, idx: number) => (
            <Card key={idx} className="overflow-hidden transition hover:shadow-md border-primary/10">
              <CardContent className="p-0 sm:flex sm:items-center sm:justify-between">
                <div className="flex items-start gap-4 p-5 sm:flex-1">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-destructive/10 text-destructive mt-0.5">
                    <AlertCircle className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-semibold">{topic.name}</h3>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Badge variant="secondary">{topic.part}</Badge>
                      <span>•</span>
                      <span>Tỉ lệ lỗi: <strong className="text-destructive">{topic.err}%</strong></span>
                    </div>
                  </div>
                </div>
                <div className="bg-muted/50 p-5 sm:w-48 sm:bg-transparent sm:pl-0">
                  <Button 
                    className="w-full bg-accent hover:bg-accent/90 text-accent-foreground"
                    onClick={() => handleReview(topic)}
                  >
                    Ôn tập ngay
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        ) : (
          <div className="text-center py-12 border rounded-xl bg-card">
            <CheckCircle2 className="h-12 w-12 text-muted-foreground/30 mx-auto mb-3" />
            <p className="text-muted-foreground">Bạn chưa có dữ liệu điểm yếu nào. Hãy làm bài để AI đánh giá nhé!</p>
          </div>
        )}
      </div>
    </div>
  );
}
