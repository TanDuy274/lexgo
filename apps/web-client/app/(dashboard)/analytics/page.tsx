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
import { useRouter } from "next/navigation";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  Radar,
  Legend,
  PolarRadiusAxis,
} from "recharts";
import { Loader2, TrendingUp, Brain, Clock, Target } from "lucide-react";
import { apiFetch } from "@/lib/api";

export default function AnalyticsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [analytics, setAnalytics] = useState<any>(null);

  useEffect(() => {
    async function fetchAnalytics() {
      try {
        const res = await apiFetch(
          "/api/practice-svc/attempts/analytics/dashboard",
        );
        if (res.ok) {
          const data = await res.json();
          setAnalytics(data);
        }
      } catch (err) {
        console.error("Failed to fetch analytics:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchAnalytics();
  }, []);

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const progressData = analytics?.progressData || [];
  const skillData = analytics?.skillData || [];
  // For time management, we might not have it from backend yet, so we can keep a placeholder or empty
  const timeManagementData = analytics?.timeManagementData || [];
  const grammarTopics = analytics?.weakTopics || [];

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-4 sm:p-6 lg:p-8">
      <div>
        <h1 className="font-display text-3xl font-bold">Thống kê chi tiết</h1>
        <p className="text-muted-foreground mt-1">
          Phân tích sâu kết quả học tập và hiệu suất của bạn
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-4">
        <Card className="border-0 shadow-(--shadow-card)">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <p className="text-sm font-medium text-muted-foreground">
                  Điểm hiện tại
                </p>
                <p className="text-3xl font-bold">
                  {analytics?.currentScore || "—"}
                </p>
              </div>
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-primary/10 text-primary">
                <TrendingUp className="h-6 w-6" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-(--shadow-card)">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <p className="text-sm font-medium text-muted-foreground">
                  Tổng thời gian
                </p>
                <p className="text-3xl font-bold">
                  {analytics?.studyTimeStr || "—"}
                </p>
              </div>
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-blue-500/10 text-blue-500">
                <Clock className="h-6 w-6" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-(--shadow-card)">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <p className="text-sm font-medium text-muted-foreground">
                  Câu đã làm
                </p>
                <p className="text-3xl font-bold">
                  {analytics?.totalQuestionsDone ?? "—"}
                </p>
              </div>
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-green-500/10 text-green-500">
                <Brain className="h-6 w-6" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-(--shadow-card)">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <p className="text-sm font-medium text-muted-foreground">
                  Độ chính xác
                </p>
                <p className="text-3xl font-bold">
                  {analytics?.overallAccuracy != null
                    ? `${analytics.overallAccuracy}%`
                    : "—"}
                </p>
              </div>
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-orange-500/10 text-orange-500">
                <Target className="h-6 w-6" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-0 shadow-(--shadow-card)">
          <CardHeader>
            <CardTitle>Tiến độ điểm số</CardTitle>
            <CardDescription>
              Sự thay đổi điểm dự đoán qua các tuần
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={progressData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="var(--color-border)"
                  />
                  <XAxis
                    dataKey="d"
                    stroke="var(--color-muted-foreground)"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="var(--color-muted-foreground)"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--color-card)",
                      border: "1px solid var(--color-border)",
                      borderRadius: "8px",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke="var(--color-primary)"
                    strokeWidth={3}
                    dot={{ r: 4 }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-(--shadow-card)">
          <CardHeader>
            <CardTitle>Phân tích Kỹ năng (7 Parts)</CardTitle>
            <CardDescription>
              Mức độ thành thạo ở từng phần thi (%)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart
                  cx="50%"
                  cy="50%"
                  outerRadius="70%"
                  data={skillData}
                >
                  <PolarGrid stroke="var(--color-border)" />
                  <PolarAngleAxis
                    dataKey="skill"
                    tick={{
                      fill: "var(--color-muted-foreground)",
                      fontSize: 12,
                    }}
                  />
                  <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                  <Radar
                    name="Độ chính xác"
                    dataKey="score"
                    stroke="var(--color-accent)"
                    fill="var(--color-accent)"
                    fillOpacity={0.5}
                  />
                  <Tooltip />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-0 shadow-(--shadow-card)">
          <CardHeader>
            <CardTitle>Quản lý thời gian</CardTitle>
            <CardDescription>
              Thời gian làm trung bình 1 câu (giây) so với thời gian khuyến nghị
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={timeManagementData}
                  margin={{ top: 20, right: 30, left: 0, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="var(--color-border)"
                  />
                  <XAxis
                    dataKey="part"
                    stroke="var(--color-muted-foreground)"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="var(--color-muted-foreground)"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--color-card)",
                      border: "1px solid var(--color-border)",
                      borderRadius: "8px",
                    }}
                  />
                  <Legend />
                  <Bar
                    name="Thực tế (giây/câu)"
                    dataKey="avgTime"
                    fill="var(--color-destructive)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    name="Khuyến nghị"
                    dataKey="recommended"
                    fill="var(--color-primary)"
                    fillOpacity={0.3}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-(--shadow-card)">
          <CardHeader>
            <CardTitle>Chi tiết Ngữ pháp & Từ vựng</CardTitle>
            <CardDescription>
              Các chủ đề bạn cần cải thiện nhiều nhất
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {grammarTopics.length > 0 ? (
                grammarTopics.slice(0, 5).map((topic: any, i: number) => (
                  <div key={i} className="flex flex-col gap-2 p-3 bg-secondary/5 rounded-xl border border-secondary/20">
                    <div className="flex items-start justify-between">
                      <div className="flex flex-col">
                        <span className="text-sm font-bold text-primary">
                          {topic.name || topic.part}
                        </span>
                        {topic.insight && (
                          <span className="text-[11px] text-muted-foreground mt-1 max-w-[300px] leading-relaxed">
                            ↳ {topic.insight}
                          </span>
                        )}
                        {topic.previous_accuracy !== undefined && (
                          <div className="mt-2 text-[10px] font-medium text-emerald-600 bg-emerald-50 px-2 py-1 rounded-md self-start border border-emerald-100">
                            Trước đúng {topic.previous_accuracy}% ➔ Nay đúng {topic.accuracy}%
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-4 shrink-0 mt-1">
                        <div className="flex items-center gap-2 w-[100px]">
                          <div className="h-1.5 w-full rounded-full bg-secondary">
                            <div
                              className="h-full rounded-full bg-destructive"
                              style={{ width: `${topic.err}%` }}
                            />
                          </div>
                          <span className="text-[11px] text-muted-foreground min-w-[45px] text-right">
                            {topic.err}% lỗi
                          </span>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs px-3"
                          onClick={() => {
                            const query = new URLSearchParams({
                              id: topic.id || "",
                              type: topic.type || "",
                              name: topic.name || topic.part || "",
                            });
                            router.push(`/practice/targeted?${query.toString()}`);
                          }}
                        >
                          Luyện tập
                        </Button>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-sm text-muted-foreground text-center py-10">
                  Chưa đủ dữ liệu thống kê ngữ pháp.
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
