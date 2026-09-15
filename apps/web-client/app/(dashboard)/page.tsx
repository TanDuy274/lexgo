"use client";

import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Sparkles,
  Target,
  Clock,
  BookOpen,
  Headphones,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Zap,
  BarChart3,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

const skillData = [
  { skill: "Part 1", score: 88, full: 100 },
  { skill: "Part 2", score: 72, full: 100 },
  { skill: "Part 3", score: 65, full: 100 },
  { skill: "Part 4", score: 58, full: 100 },
  { skill: "Part 5", score: 78, full: 100 },
  { skill: "Part 6", score: 70, full: 100 },
  { skill: "Part 7", score: 61, full: 100 },
];

const progressData = [
  { d: "T2", score: 640 },
  { d: "T3", score: 665 },
  { d: "T4", score: 680 },
  { d: "T5", score: 705 },
  { d: "T6", score: 720 },
  { d: "T7", score: 745 },
  { d: "CN", score: 760 },
];

const weakTopics = [
  {
    name: "Conditional sentences (loại 3)",
    part: "Part 5",
    err: 68,
    count: 24,
  },
  { name: "Inference questions", part: "Part 7", err: 61, count: 31 },
  { name: "Short conversations · số/giờ", part: "Part 3", err: 54, count: 18 },
  { name: "Prepositions of time", part: "Part 5", err: 47, count: 22 },
];

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { LearningPath } from "@/types/learning-path";

export default function Dashboard() {
  const { user } = useAuth();
  const [learningPath, setLearningPath] = useState<LearningPath | null>(null);
  const [examGoal, setExamGoal] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        const [pathRes, goalRes, analyticsRes] = await Promise.all([
          apiFetch("/api/practice-svc/learning-paths/current"),
          apiFetch("/api/user-svc/exam-goals/1"),
          apiFetch("/api/practice-svc/attempts/analytics/dashboard"),
        ]);

        if (pathRes.ok) {
          const text = await pathRes.text();
          if (text) setLearningPath(JSON.parse(text));
        }

        if (goalRes.ok) {
          const goalData = await goalRes.json();
          setExamGoal(goalData);
        }

        if (analyticsRes.ok) {
          const analyticsData = await analyticsRes.json();
          setAnalytics(analyticsData);
        }
      } catch (error) {
        console.error("Failed to fetch dashboard data:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  // Lấy tên để hiển thị (ưu tiên fullName, nếu không có thì dùng username)
  const displayName = user?.fullName || user?.username || "bạn";

  const targetScore = examGoal?.targetScore
    ? parseInt(examGoal.targetScore, 10)
    : 850;
  const currentScoreMock = analytics?.currentScore || 0;
  const scoreDiff = Math.max(0, targetScore - currentScoreMock);
  const progressPercent = Math.min(
    100,
    Math.round((currentScoreMock / targetScore) * 100),
  );

  const finalSkillData = analytics?.skillData || skillData;
  const finalWeakTopics = analytics?.weakTopics || weakTopics;

  let daysLeft = "N/A";
  if (examGoal?.targetDate) {
    const target = new Date(examGoal.targetDate);
    const now = new Date();
    const diffTime = target.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    daysLeft = diffDays > 0 ? `${diffDays} ngày` : "Đã qua";
  }

  return (
    <div className="mx-auto max-w-350 space-y-6 p-4 sm:p-6 lg:p-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-(image:--gradient-hero) p-6 text-primary-foreground shadow-(--shadow-elegant) sm:p-8">
        <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-accent/20 blur-3xl" />
        <div className="absolute -bottom-24 -left-8 h-64 w-64 rounded-full bg-secondary/30 blur-3xl" />
        <div className="relative grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-center">
          <div>
            <Badge className="mb-3 border-white/20 bg-white/10 text-primary-foreground backdrop-blur">
              <Sparkles className="mr-1 h-3 w-3" /> AI đã cập nhật lộ trình
            </Badge>
            <h1 className="font-display text-3xl font-bold leading-tight sm:text-4xl">
              Chào buổi sáng, {displayName} 👋
            </h1>
            <p className="mt-2 max-w-xl text-sm text-primary-foreground/80 sm:text-base">
              Điểm dự đoán tuần này của bạn là{" "}
              <span className="font-semibold text-accent">
                {currentScoreMock}
              </span>
              . Cần thêm <span className="font-semibold">{scoreDiff} điểm</span>{" "}
              nữa để chạm mục tiêu {targetScore}.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button
                size="lg"
                className="bg-accent text-accent-foreground hover:bg-accent/90"
              >
                <Zap className="mr-1.5 h-4 w-4" /> Luyện tập được AI đề xuất
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="border-white/30 bg-white/10 text-primary-foreground backdrop-blur hover:bg-white/20 hover:text-primary-foreground"
                render={<Link href="/practice/full-test" />}
                nativeButton={false}
              >
                Làm full test <ArrowRight className="ml-1.5 h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/5 p-5 backdrop-blur flex flex-col justify-between h-full">
            <div>
              <div className="flex items-center justify-between text-xs text-primary-foreground/70 mb-1">
                <span>Mục tiêu: {targetScore} điểm</span>
                <span className="font-semibold text-accent">
                  Còn {daysLeft}
                </span>
              </div>
              <div className="flex justify-between items-end mb-2">
                <div className="font-display text-3xl font-bold text-white">
                  {currentScoreMock} <span className="text-sm font-normal text-white/70">/ {targetScore}</span>
                </div>
                <Link href="/settings" className="text-[10px] uppercase tracking-wider text-accent hover:underline mb-1">
                  Chỉnh sửa
                </Link>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-linear-to-r from-accent to-secondary"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            <div className="mt-6 rounded-xl bg-white/5 p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 text-sm font-medium text-white">
                  🔥 Streak <span className="text-accent">{analytics?.streak ?? 0}</span> ngày
                </div>
              </div>
              <div className="flex justify-between items-center text-[10px] font-medium">
                {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((day, i) => {
                  // Giả lập logic streak: 3 ngày gần nhất được highlight
                  const isActive = i >= 3 && i <= 5; 
                  return (
                    <div
                      key={day}
                      className={`flex h-6 w-6 items-center justify-center rounded-full ${
                        isActive
                          ? "bg-accent text-accent-foreground"
                          : "bg-white/10 text-white/50"
                      }`}
                    >
                      {day}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Stat cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Streak học tập"
          value={`${analytics?.streak ?? 0} ngày`}
          hint="Học đều đặn để giữ streak"
          icon={<TrendingUp className="h-4 w-4" />}
          tone="success"
        />
        <StatCard
          label="Câu đã làm tuần này"
          value={`${analytics?.questionsDoneThisWeek ?? 0}`}
          hint="Mục tiêu 350"
          icon={<CheckCircle2 className="h-4 w-4" />}
          progress={Math.min(
            100,
            Math.round(((analytics?.questionsDoneThisWeek ?? 0) / 350) * 100),
          )}
        />
        <StatCard
          label="Thời gian học"
          value={analytics?.studyTimeStr || "0h 0m"}
          hint="Tổng thời gian làm bài"
          icon={<Clock className="h-4 w-4" />}
        />
        <StatCard
          label="Từ vựng cần ôn tập"
          value={`${analytics?.vocabReviewCount ?? 0}`}
          hint="Đến hạn Spaced Repetition"
          icon={<BookOpen className="h-4 w-4" />}
          progress={100}
        />
      </section>

      {/* Charts row */}
      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2 border-0 shadow-(--shadow-card)">
          <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
            <div>
              <CardTitle className="font-display">
                Điểm dự đoán 7 ngày
              </CardTitle>
              <CardDescription>
                Cập nhật liên tục từ AI Analytics
              </CardDescription>
            </div>
            <Badge variant="secondary" className="gap-1">
              <TrendingUp className="h-3 w-3" /> +18%
            </Badge>
          </CardHeader>
          <CardContent>
            <div className="min-h-0 min-w-0">
              <ResponsiveContainer width="100%" aspect={2.5}>
                <LineChart data={analytics?.progressData || progressData}>
                  <defs>
                    <linearGradient id="lineFill" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="var(--color-primary)" />
                      <stop offset="100%" stopColor="var(--color-accent)" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="var(--color-border)"
                    vertical={false}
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
                    domain={[600, 800]}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--color-card)",
                      border: "1px solid var(--color-border)",
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke="url(#lineFill)"
                    strokeWidth={3}
                    dot={{ fill: "var(--color-primary)", r: 4 }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-(--shadow-card)">
          <CardHeader className="pb-2">
            <CardTitle className="font-display">Năng lực theo Part</CardTitle>
            <CardDescription>Phân bố % đúng theo 7 Part</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="min-h-0 min-w-0">
              <ResponsiveContainer width="100%" aspect={1.5}>
                <RadarChart data={finalSkillData}>
                  <PolarGrid stroke="var(--color-border)" />
                  <PolarAngleAxis
                    dataKey="skill"
                    tick={{
                      fill: "var(--color-muted-foreground)",
                      fontSize: 11,
                    }}
                  />
                  <Radar
                    dataKey="score"
                    stroke="var(--color-primary)"
                    fill="var(--color-primary)"
                    fillOpacity={0.35}
                  />
                  <Radar
                    dataKey="full"
                    stroke="var(--color-accent)"
                    fill="var(--color-accent)"
                    fillOpacity={0.05}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Weak topics + AI plan */}
      <section className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3 border-0 shadow-(--shadow-card)">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="font-display">
                Chủ đề cần cải thiện
              </CardTitle>
              <CardDescription>
                Phát hiện từ 12 bài luyện gần nhất
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              render={<Link href="/assessment" />}
              nativeButton={false}
            >
              Xem lộ trình ôn tập <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {finalWeakTopics.map((t: any) => (
              <div
                key={t.name}
                className="group flex items-center gap-3 rounded-xl border bg-card p-3 transition hover:border-primary/30 hover:shadow-sm"
              >
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-destructive/10 text-destructive">
                  <AlertCircle className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <div className="truncate text-sm font-medium">{t.name}</div>
                    <Badge variant="outline" className="shrink-0 text-[10px]">
                      {t.part}
                    </Badge>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Progress value={t.err} className="h-1.5" />
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {t.err}% lỗi sai · {t.count} câu
                    </span>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="shrink-0 opacity-0 group-hover:opacity-100"
                  render={<Link href="/practice/full-test" />}
                  nativeButton={false}
                >
                  Luyện <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="relative overflow-hidden border-0 shadow-(--shadow-card) lg:col-span-2">
          <div className="absolute inset-0 bg-linear-to-br from-primary via-primary to-secondary" />
          <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-accent/30 blur-3xl" />
          <div className="relative text-primary-foreground">
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2">
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-white/15 backdrop-blur">
                  <Sparkles className="h-4 w-4 text-accent" />
                </div>
                <CardTitle className="font-display text-primary-foreground">
                  {loading
                    ? "Đang tải lộ trình..."
                    : learningPath
                      ? (
                          learningPath.modules.find(
                            (m) => m.status === "in_progress",
                          ) || learningPath.modules[0]
                        )?.title
                      : "Chưa có lộ trình"}
                </CardTitle>
              </div>
              <CardDescription className="text-primary-foreground/70 line-clamp-2">
                {loading
                  ? "Vui lòng chờ AI..."
                  : learningPath
                    ? (
                        learningPath.modules.find(
                          (m) => m.status === "in_progress",
                        ) || learningPath.modules[0]
                      )?.description
                    : "Vui lòng thực hiện Pretest để AI tạo lộ trình cá nhân hóa."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {currentScoreMock === 0 ? (
                <div className="flex flex-col items-center py-4 space-y-4">
                  <div className="text-center">
                    <p className="text-sm text-primary-foreground/90">
                      Hãy hoàn thành bài kiểm tra đầu vào (Pre-test) để hệ thống
                      AI đánh giá chính xác năng lực và tạo lộ trình học phù hợp
                      nhất cho bạn!
                    </p>
                  </div>
                  <Button
                    className="w-full bg-accent text-accent-foreground hover:bg-accent/90"
                    render={
                      <Link href="/exam/c5338885-6a3f-469c-944c-6d1e068fc5c4?mode=exam&scope=all" />
                    }
                    nativeButton={false}
                  >
                    <Target className="mr-1.5 h-4 w-4" /> Làm bài đánh giá năng
                    lực
                  </Button>
                </div>
              ) : (
                <>
                  {!loading &&
                    learningPath &&
                    (
                      learningPath.modules.find(
                        (m) => m.status === "in_progress",
                      ) || learningPath.modules[0]
                    )?.tasks.map((task) => {
                      let IconComponent = BookOpen;
                      if (task.taskType === "lesson") IconComponent = BookOpen;
                      if (task.taskType === "mini_test")
                        IconComponent = BarChart3;
                      if (task.taskType === "vocab_practice")
                        IconComponent = Headphones;

                      let taskLink = "/practice/full-test";
                      if (
                        task.taskType === "full_test" ||
                        task.taskType === "mini_test"
                      ) {
                        taskLink = `/exam/${task.referenceId || 1}?mode=exam&scope=all`;
                      } else if (task.taskType === "vocab_practice") {
                        taskLink = `/practice/vocab/${task.referenceId || "default"}`;
                      }

                      return (
                        <Link
                          key={task.id}
                          href={taskLink}
                          className="flex items-center gap-3 rounded-xl border border-white/15 bg-white/5 p-3 backdrop-blur transition hover:bg-white/10"
                        >
                          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent/20 text-accent">
                            <IconComponent className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium text-primary-foreground">
                              {task.taskType === "lesson"
                                ? "Bài học lý thuyết"
                                : task.taskType === "mini_test"
                                  ? "Bài kiểm tra ngắn"
                                  : task.taskType === "full_test"
                                    ? "Thi thử toàn diện"
                                    : "Luyện từ vựng"}
                            </div>
                            <div className="truncate text-[11px] text-primary-foreground/60">
                              {task.estimatedDurationMinutes} phút
                            </div>
                          </div>
                          <ArrowRight className="h-4 w-4 text-primary-foreground/60" />
                        </Link>
                      );
                    })}
                  {loading && (
                    <div className="text-sm text-primary-foreground/70 animate-pulse">
                      Đang tải danh sách bài tập...
                    </div>
                  )}
                  {learningPath &&
                    (() => {
                      const currentTask = (
                        learningPath.modules.find(
                          (m) => m.status === "in_progress",
                        ) || learningPath.modules[0]
                      )?.tasks[0];
                      let taskLink = "/practice/full-test";
                      if (currentTask) {
                        if (
                          currentTask.taskType === "full_test" ||
                          currentTask.taskType === "mini_test"
                        ) {
                          taskLink = `/exam/${currentTask.referenceId || 1}?mode=exam&scope=all`;
                        } else if (currentTask.taskType === "vocab_practice") {
                          taskLink = `/practice/vocab/${currentTask.referenceId || "default"}`;
                        }
                      }
                      return (
                        <Button
                          className="mt-2 w-full bg-accent text-accent-foreground hover:bg-accent/90"
                          render={<Link href={taskLink} />}
                          nativeButton={false}
                        >
                          <Target className="mr-1.5 h-4 w-4" /> Bắt đầu lộ trình
                        </Button>
                      );
                    })()}
                  {!learningPath && !loading && (
                    <Button className="mt-2 w-full bg-accent text-accent-foreground hover:bg-accent/90">
                      <Target className="mr-1.5 h-4 w-4" /> Bắt đầu lộ trình
                    </Button>
                  )}
                </>
              )}
            </CardContent>
          </div>
        </Card>
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  icon,
  tone,
  progress,
}: {
  label: string;
  value: string;
  hint: string;
  icon: React.ReactNode;
  tone?: "success";
  progress?: number;
}) {
  return (
    <Card className="border-0 shadow-(--shadow-card)">
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <div className="text-xs font-medium text-muted-foreground">
            {label}
          </div>
          <div
            className={`grid h-8 w-8 place-items-center rounded-lg ${
              tone === "success"
                ? "bg-success/10 text-success"
                : "bg-primary/10 text-primary"
            }`}
          >
            {icon}
          </div>
        </div>
        <div className="mt-2 font-display text-2xl font-bold tracking-tight">
          {value}
        </div>
        <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
        {progress !== undefined && (
          <Progress value={progress} className="mt-3 h-1.5" />
        )}
      </CardContent>
    </Card>
  );
}
