"use client";

import Link from "next/link";
import { useEffect, useState, useRef } from "react";
import {
  Rocket,
  CalendarDays,
  Flame,
  Target,
  Clock,
  BookOpen,
  Headphones,
  FileText,
  MessageCircle,
  PenTool,
  Video,
  ChevronDown,
  Settings,
  ArrowRight
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DailyGoalModal, DailyGoalConfig, defaultDailyGoalConfig } from "@/components/dashboard/DailyGoalModal";

export default function Dashboard() {
  const { user } = useAuth();
  const [examGoal, setExamGoal] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [editableRecentScore, setEditableRecentScore] = useState<number | null>(null);
  const [editableTargetScore, setEditableTargetScore] = useState<number | null>(null);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [isDailyGoalModalOpen, setIsDailyGoalModalOpen] = useState(false);
  const [activeTimeframe, setActiveTimeframe] = useState<"today" | "week" | "month" | "all" | "custom">("today");
  const [customDateRange, setCustomDateRange] = useState({ from: "", to: "" });
  const [expandedStat, setExpandedStat] = useState<number | null>(null);

  useEffect(() => {
    async function fetchData() {
      try {
        let analyticsUrl = `/api/practice-svc/attempts/analytics/dashboard?timeframe=${activeTimeframe}`;
        if (activeTimeframe === "custom" && customDateRange.from && customDateRange.to) {
          analyticsUrl += `&from=${customDateRange.from}&to=${customDateRange.to}`;
        } else if (activeTimeframe === "custom") {
          return; // Don't fetch if custom dates are incomplete
        }

        const [goalRes, analyticsRes] = await Promise.all([
          apiFetch("/api/user-svc/exam-goals/1"),
          apiFetch(analyticsUrl),
        ]);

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
  }, [activeTimeframe, customDateRange]);

  const displayName = user?.fullName || user?.username || "bạn";
  const targetScore = editableTargetScore ?? (examGoal?.targetScore ? parseInt(examGoal.targetScore, 10) : 850);
  const currentScoreMock = editableRecentScore ?? (examGoal?.recentScore ? parseInt(examGoal.recentScore, 10) : analytics?.currentScore || 0);
  const scoreDiff = Math.max(0, targetScore - currentScoreMock);
  const progressPercent = Math.min(100, Math.round((currentScoreMock / targetScore) * 100));

  const handleUpdateScore = (field: "recentScore" | "targetScore", delta: number) => {
    let newValue: number;
    if (field === "recentScore") {
      newValue = Math.max(0, Math.min(990, currentScoreMock + delta));
      setEditableRecentScore(newValue);
    } else {
      newValue = Math.max(0, Math.min(990, targetScore + delta));
      setEditableTargetScore(newValue);
    }

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = setTimeout(async () => {
      try {
        const payload = {
          examId: 1,
          targetScore: (field === "targetScore" ? newValue : targetScore).toString(),
          targetDate: examGoal?.targetDate || new Date(new Date().setMonth(new Date().getMonth() + 3)).toISOString(),
          purpose: examGoal?.purpose || "",
          currentLevel: examGoal?.currentLevel || "newbie",
          recentScore: (field === "recentScore" ? newValue : currentScoreMock).toString(),
          dailyMinutes: examGoal?.dailyMinutes || 30,
          studyDays: examGoal?.studyDays || ["T2", "T3", "T4", "T5", "T6"],
          focusSkills: examGoal?.focusSkills || [],
          timeSlot: examGoal?.timeSlot || ""
        };
        await apiFetch("/api/user-svc/exam-goals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch (err) {
        console.error("Failed to update goal", err);
      }
    }, 500);
  };

  const handleSaveDailyGoalConfig = async (newConfig: DailyGoalConfig) => {
    try {
      const payload = {
        ...examGoal,
        examId: 1,
        dailyGoalConfig: newConfig
      };
      const res = await apiFetch("/api/user-svc/exam-goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setExamGoal((prev: any) => ({ ...prev, dailyGoalConfig: newConfig }));
      }
    } catch (err) {
      console.error("Failed to save daily goals", err);
    }
  };

  let daysLeft = "N/A";
  let hasDate = false;
  if (examGoal?.targetDate) {
    const target = new Date(examGoal.targetDate);
    const now = new Date();
    const diffTime = target.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    if (diffDays > 0) {
      daysLeft = `${diffDays}`;
      hasDate = true;
    } else {
      daysLeft = "Đã qua";
    }
  }

  const streak = analytics?.streak ?? 0;
  const questionsDone = analytics?.questionsDoneThisWeek ?? 0;
  const vocabReview = analytics?.vocabReviewCount ?? 0;
  const studyTime = analytics?.studyTimeStr || "0m";
  const detailedStats = analytics?.detailedStats || null;

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-4 sm:p-6 lg:p-8 bg-[#F8FAFC] min-h-screen">
      
      {/* 1. Hero Section */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#E0F2FE] to-[#EFF6FF] p-8 shadow-sm border border-blue-100">
        <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-100/50 px-3 py-1 mb-4 border border-blue-200/50">
              <Rocket className="h-4 w-4 text-orange-500" />
              <span className="text-xs font-bold text-blue-800 uppercase tracking-wider">Lexgo TOEIC cùng bạn</span>
            </div>
            <h1 className="font-display text-3xl font-extrabold leading-tight text-slate-900 sm:text-4xl mb-3">
              {displayName},<br/>luyện tiếp thôi! 💪
            </h1>
            <p className="text-slate-600 text-sm md:text-base">
              Mỗi ngày một chút, điểm số sẽ tự nói lên sự nỗ lực của bạn.
            </p>
          </div>

          <div className="relative w-full max-w-sm h-32 md:h-40 flex items-center justify-end">
            {/* Mascot Placeholder */}
            {/* <div className="absolute right-32 bottom-0 w-32 h-32 md:w-40 md:h-40 bg-blue-200 rounded-full flex items-center justify-center shadow-inner overflow-hidden border-4 border-white">
               <span className="text-4xl">🐱</span>
            </div> */}
            
            {/* Speech Bubble */}
            {/* <div className="relative z-20 bg-white rounded-2xl p-4 shadow-lg border border-slate-100 text-sm font-medium text-slate-700 max-w-[200px] -mt-10 mr-4">
              TOEIC không khó, chỉ cần bạn không bỏ cuộc!
              <div className="absolute top-1/2 -left-2 w-4 h-4 bg-white border-l border-b border-slate-100 transform -translate-y-1/2 rotate-45"></div>
            </div> */}
          </div>
        </div>
      </section>

      {/* 2. Top 4 Metric Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Điểm số của bạn */}
        <Card className="rounded-3xl border-slate-100 shadow-sm overflow-hidden">
          <CardContent className="p-6 h-full flex flex-col">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">Điểm số của bạn</h3>
            
            <div className="flex-1 space-y-4">
              <div>
                <div className="text-[10px] text-slate-500 mb-1">Điểm thi thử hiện tại</div>
                <div className="flex items-center gap-3">
                  <button onClick={() => handleUpdateScore("recentScore", -5)} className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-400 hover:bg-slate-50 transition-colors">-</button>
                  <span className="text-4xl font-display font-bold text-blue-600 w-16 text-center">{currentScoreMock}</span>
                  <button onClick={() => handleUpdateScore("recentScore", 5)} className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-400 hover:bg-slate-50 transition-colors">+</button>
                </div>
                <div className="text-[10px] text-slate-400 mt-1">Bạn tự đánh giá — làm đề thi thử để tự cập nhật</div>
              </div>
              
              <div>
                <div className="text-[10px] text-slate-500 mb-1">Điểm mục tiêu</div>
                <div className="flex items-center gap-3">
                  <button onClick={() => handleUpdateScore("targetScore", -5)} className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-400 hover:bg-slate-50 transition-colors">-</button>
                  <span className="text-3xl font-display font-bold text-emerald-500 w-16 text-center">{targetScore}</span>
                  <button onClick={() => handleUpdateScore("targetScore", 5)} className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-400 hover:bg-slate-50 transition-colors">+</button>
                </div>
                <Link href="/goal-setting" className="text-[10px] font-bold text-blue-600 mt-1 hover:underline inline-block">
                  Đặt bằng preset (500/650/750/850/900) →
                </Link>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Điểm còn thiếu */}
        <Card className="rounded-3xl border-slate-100 shadow-sm overflow-hidden">
          <CardContent className="p-6 h-full flex flex-col items-center justify-center">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4 w-full text-left">Điểm còn thiếu</h3>
            
            <div className="relative w-36 h-36 flex items-center justify-center mt-2">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="40" stroke="#F1F5F9" strokeWidth="12" fill="none" />
                <circle 
                  cx="50" 
                  cy="50" 
                  r="40" 
                  stroke="#3B82F6" 
                  strokeWidth="12" 
                  fill="none" 
                  strokeLinecap="round" 
                  strokeDasharray={`${progressPercent * 2.51} 251`}
                />
              </svg>
              <div className="absolute flex flex-col items-center justify-center">
                <span className="text-3xl font-display font-bold text-blue-600">+{scoreDiff}</span>
                <span className="text-[10px] text-slate-500">điểm cần đạt thêm</span>
              </div>
            </div>
            
            <div className="text-[11px] text-slate-500 mt-6 font-medium">Hoàn thành {progressPercent}% mục tiêu</div>
          </CardContent>
        </Card>

        {/* Số ngày đến ngày thi */}
        <Card className="rounded-3xl border-slate-100 shadow-sm overflow-hidden bg-slate-50/50">
          <CardContent className="p-6 h-full flex flex-col items-center justify-center">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-6 w-full text-left">Số ngày đến ngày thi</h3>
            
            <div className="w-16 h-16 bg-white rounded-2xl shadow-sm border border-slate-100 flex items-center justify-center mb-4 text-slate-400">
              <CalendarDays className="w-8 h-8" />
            </div>
            
            {hasDate ? (
              <>
                <div className="text-4xl font-display font-bold text-slate-800">{daysLeft}</div>
                <div className="text-xs text-slate-500 mt-1">ngày nữa</div>
              </>
            ) : (
              <>
                <div className="text-sm font-medium text-slate-600 mb-3">Chưa đặt ngày thi</div>
                <Button
                  size="sm"
                  className="bg-blue-600 hover:bg-blue-700 text-white rounded-full px-6"
                  render={<Link href="/goal-setting" />}
                  nativeButton={false}
                >
                  <CalendarDays className="w-4 h-4 mr-2" /> Đặt ngày thi
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        {/* Động lực học */}
        <Card className="rounded-3xl border-slate-100 shadow-sm overflow-hidden">
          <CardContent className="p-6 h-full flex flex-col">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">Động lực học</h3>
            
            <div className="space-y-4 flex-1 flex flex-col justify-center">
              <div className="flex items-center gap-4 bg-orange-50/50 p-3 rounded-2xl border border-orange-100/50">
                <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm text-orange-500">
                  <Flame className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 font-medium">Chuỗi ngày</div>
                  <div className="text-xl font-bold text-slate-800 leading-none mt-1">{streak} <span className="text-sm font-normal">ngày</span></div>
                  <div className="text-[10px] text-slate-400 mt-1">Số ngày học liên tiếp</div>
                </div>
              </div>

              <div className="flex items-center gap-4 bg-blue-50/50 p-3 rounded-2xl border border-blue-100/50">
                <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm text-blue-500">
                  <Target className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 font-medium">Câu đã làm</div>
                  <div className="text-xl font-bold text-slate-800 leading-none mt-1">{questionsDone} <span className="text-sm font-normal">câu</span></div>
                  <div className="text-[10px] text-slate-400 mt-1">Trong 7 ngày qua</div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* 3. Tabs */}
      <div className="flex items-center justify-between border-b border-slate-200">
        <div className="flex space-x-8">
          {[
            { id: "today", label: "Hôm nay" },
            { id: "week", label: "Tuần" },
            { id: "month", label: "Tháng" },
            { id: "all", label: "Tất cả" }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTimeframe(tab.id as any)}
              className={`px-4 py-3 text-sm font-bold border-b-2 flex items-center gap-1 ${
                activeTimeframe === tab.id
                  ? "text-blue-600 border-blue-600"
                  : "text-slate-500 border-transparent hover:text-slate-700"
              }`}
            >
              {tab.label} 
            </button>
          ))}
          <div className="flex items-center gap-2">
            <button 
              onClick={() => setActiveTimeframe("custom")}
              className={`px-4 py-3 text-sm font-bold border-b-2 flex items-center gap-1 ${
                activeTimeframe === "custom"
                  ? "text-blue-600 border-blue-600"
                  : "text-slate-500 border-transparent hover:text-slate-700"
              }`}
            >
              Tùy chỉnh
            </button>
            {activeTimeframe === "custom" && (
              <div className="flex items-center gap-2 ml-4">
                <input 
                  type="date" 
                  value={customDateRange.from}
                  onChange={(e) => setCustomDateRange(prev => ({ ...prev, from: e.target.value }))}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <span className="text-slate-400">-</span>
                <input 
                  type="date" 
                  value={customDateRange.to}
                  onChange={(e) => setCustomDateRange(prev => ({ ...prev, to: e.target.value }))}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. Detailed Stats Grid */}
      <section className="flex flex-wrap gap-4">
        {[
          { key: "time", label: "THỜI GIAN HỌC", value: studyTime, sub: "Hôm nay", icon: Clock, color: "text-blue-500", bg: "bg-blue-50" },
          { key: "practice", label: "LUYỆN ĐỀ", value: `${detailedStats?.practice?.questionsDone || 0} câu`, sub: "Hôm nay", icon: FileText, color: "text-blue-500", bg: "bg-blue-50", hasDropdown: true },
          { key: "reading", label: "ĐỌC", value: `${detailedStats?.reading?.total || 0} câu`, sub: "Hôm nay", icon: BookOpen, color: "text-emerald-500", bg: "bg-emerald-50", hasDropdown: true },
          { key: "listening", label: "NGHE", value: `${detailedStats?.listening?.total || 0} câu`, sub: "Hôm nay", icon: Headphones, color: "text-indigo-500", bg: "bg-indigo-50", hasDropdown: true },
          { key: "vocab", label: "TỪ VỰNG", value: `${detailedStats?.vocab?.learned || 0} từ học/ôn`, sub: "Hôm nay", icon: BookOpen, color: "text-amber-500", bg: "bg-amber-50", hasDropdown: true }
        ].map((stat, i) => {
          const isActive = expandedStat === i;
          return (
            <div 
              key={i} 
              onClick={() => stat.hasDropdown ? setExpandedStat(isActive ? null : i) : null}
              className={`bg-white rounded-2xl p-4 border flex-1 min-w-[200px] flex flex-col justify-between transition-colors ${
                stat.hasDropdown ? "cursor-pointer hover:border-blue-300" : ""
              } ${isActive ? "border-blue-500 shadow-md ring-1 ring-blue-500/20" : "border-slate-100 shadow-sm"}`}
            >
              <div className="flex justify-between items-start mb-4">
                <div className={`w-10 h-10 rounded-xl ${stat.bg} flex items-center justify-center ${stat.color}`}>
                  <stat.icon className="w-5 h-5" />
                </div>
                {stat.hasDropdown && <ChevronDown className={`w-4 h-4 transition-transform ${isActive ? "rotate-180 text-blue-500" : "text-slate-300"}`} />}
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] font-bold text-slate-500 tracking-wider">{stat.label}</span>
                </div>
                <div className="text-xl font-bold text-slate-800 mb-1">{stat.value}</div>
                <div className="text-[10px] text-slate-400">{stat.sub}</div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Expanded Detailed Panel */}
      {expandedStat !== null && detailedStats && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              CHI TIẾT · {
                expandedStat === 1 ? "LUYỆN ĐỀ" : 
                expandedStat === 2 ? "ĐỌC" : 
                expandedStat === 3 ? "NGHE" : "TỪ VỰNG"
              }
            </h3>
            <button onClick={() => setExpandedStat(null)} className="text-sm font-medium text-slate-400 hover:text-slate-600">Đóng</button>
          </div>
          
          {expandedStat === 1 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-orange-200 rounded-xl p-4 flex flex-col gap-3 relative overflow-hidden bg-white">
                <div className="absolute left-0 top-2 bottom-2 w-1 bg-orange-400 rounded-r-md"></div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-orange-50 flex items-center justify-center text-orange-500">
                    <Target className="w-4 h-4" />
                  </div>
                  <span className="font-bold text-slate-700">Tiến độ luyện tập</span>
                </div>
                <div>
                  <div className="font-bold text-slate-800">{detailedStats.practice.questionsDone} câu đã làm</div>
                  <div className="text-xs text-slate-500">Trong khoảng thời gian này</div>
                </div>
              </div>
              <div className="border border-orange-200 rounded-xl p-4 flex flex-col gap-3 relative overflow-hidden bg-white">
                <div className="absolute left-0 top-2 bottom-2 w-1 bg-orange-400 rounded-r-md"></div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-orange-50 flex items-center justify-center text-orange-500">
                    <FileText className="w-4 h-4" />
                  </div>
                  <span className="font-bold text-slate-700">Tiến độ luyện thi</span>
                </div>
                <div>
                  <div className="font-bold text-slate-800">{detailedStats.practice.examsDone} đề thi đã hoàn thành</div>
                  <div className="text-xs text-slate-500">Trong khoảng thời gian này</div>
                </div>
              </div>
            </div>
          )}

          {expandedStat === 2 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { label: "Ngữ pháp", count: detailedStats.reading.grammar, icon: BookOpen },
                { label: "Part 5 – Câu chưa hoàn chỉnh", count: detailedStats.reading.part5, icon: FileText },
                { label: "Part 6 – Đoạn văn điền từ", count: detailedStats.reading.part6, icon: FileText },
                { label: "Part 7 – Đọc hiểu", count: detailedStats.reading.part7, icon: FileText }
              ].map((item, i) => (
                <div key={i} className="border border-blue-200 rounded-xl p-4 flex flex-col gap-3 relative overflow-hidden bg-white">
                  <div className="absolute left-0 top-2 bottom-2 w-1 bg-blue-400 rounded-r-md"></div>
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center text-blue-500">
                      <item.icon className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-slate-700 text-sm">{item.label}</span>
                  </div>
                  <div>
                    <div className="font-bold text-slate-800">{item.count} câu đã làm</div>
                    <div className="text-xs text-slate-500">Trong khoảng thời gian này</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {expandedStat === 3 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { label: "Part 1 – Mô tả tranh", count: detailedStats.listening.part1, icon: BookOpen, color: "blue" },
                { label: "Part 2 – Hỏi đáp", count: detailedStats.listening.part2, icon: MessageCircle, color: "blue" },
                { label: "Part 3 – Hội thoại", count: detailedStats.listening.part3, icon: Headphones, color: "blue" },
                { label: "Part 4 – Bài nói", count: detailedStats.listening.part4, icon: Headphones, color: "blue" },
                { label: "Nghe chép chính tả", count: detailedStats.listening.dictation, icon: PenTool, color: "red" }
              ].map((item, i) => (
                <div key={i} className={`border ${item.color === 'red' ? 'border-red-200' : 'border-blue-200'} rounded-xl p-4 flex flex-col gap-3 relative overflow-hidden bg-white`}>
                  <div className={`absolute left-0 top-2 bottom-2 w-1 ${item.color === 'red' ? 'bg-red-400' : 'bg-blue-400'} rounded-r-md`}></div>
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg ${item.color === 'red' ? 'bg-red-50 text-red-500' : 'bg-blue-50 text-blue-500'} flex items-center justify-center`}>
                      <item.icon className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-slate-700 text-sm">{item.label}</span>
                  </div>
                  <div>
                    <div className="font-bold text-slate-800">{item.count} câu (bài) đã xong</div>
                    <div className="text-xs text-slate-500">Trong khoảng thời gian này</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {expandedStat === 4 && (
            <div className="border border-dashed border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center text-center bg-slate-50/50">
              <BookOpen className="w-10 h-10 text-slate-300 mb-4" />
              <div className="font-bold text-slate-700 mb-1">Chưa có dữ liệu từ vựng</div>
              <div className="text-sm text-slate-500">Hãy bắt đầu học một bộ từ để theo dõi tiến độ.</div>
            </div>
          )}
        </section>
      )}

      {/* Divider with Label */}
      <div className="relative py-4">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-slate-200"></div>
        </div>
        <div className="relative flex justify-center">
          <span className="bg-[#F8FAFC] px-4 text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
            <Target className="w-4 h-4" /> Mục tiêu hôm nay
          </span>
        </div>
      </div>

      {/* 5. Daily Goals */}
      <section className="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm">
        {(() => {
          const dailyGoalsData = [
            { label: "Đọc", current: analytics?.dailyProgress?.reading || 0, unit: "câu", key: "reading" as const },
            { label: "Nghe", current: analytics?.dailyProgress?.listening || 0, unit: "câu", key: "listening" as const },
            { label: "Từ vựng", current: analytics?.dailyProgress?.vocab || 0, unit: "từ", key: "vocab" as const },
            { label: "Luyện đề", current: analytics?.dailyProgress?.practice || 0, unit: "câu", key: "practice" as const }
          ];
          
          const totalEnabledGoals = dailyGoalsData.filter(g => examGoal?.dailyGoalConfig?.[g.key]?.enabled ?? defaultDailyGoalConfig[g.key].enabled).length;
          const completedGoals = dailyGoalsData.filter(g => {
            const target = examGoal?.dailyGoalConfig?.[g.key]?.value || defaultDailyGoalConfig[g.key].value;
            const enabled = examGoal?.dailyGoalConfig?.[g.key]?.enabled ?? defaultDailyGoalConfig[g.key].enabled;
            return enabled && g.current >= target;
          }).length;
        
          return (
            <div className="flex flex-col lg:flex-row gap-8">
              {/* Left Summary */}
              <div className="lg:w-1/3 pr-8 lg:border-r border-slate-100">
                <div className="flex justify-between items-center mb-8">
                  <div className="flex items-center gap-2 text-slate-800 font-bold">
                    <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-600">
                      <Target className="w-4 h-4" />
                    </div>
                    Mục tiêu hôm nay
                  </div>
                  <span className="text-xs text-slate-400 font-medium">{completedGoals}/{totalEnabledGoals} hoàn thành</span>
                </div>
    
                <div className="grid grid-cols-4 gap-2">
                  {dailyGoalsData.map((item, i) => {
                    const target = examGoal?.dailyGoalConfig?.[item.key]?.value || defaultDailyGoalConfig[item.key].value;
                    const enabled = examGoal?.dailyGoalConfig?.[item.key]?.enabled ?? defaultDailyGoalConfig[item.key].enabled;
                    const pct = enabled && target > 0 ? Math.min(100, Math.round((item.current / target) * 100)) : 0;
                    return (
                      <div key={i} className={`flex flex-col items-center gap-2 ${!enabled ? 'opacity-30' : ''}`}>
                        <div className="w-12 h-12 rounded-full border-4 border-slate-100 flex items-center justify-center text-[10px] font-bold text-slate-800">
                          {pct}%
                        </div>
                        <span className="text-[10px] text-slate-500 font-medium">{item.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
    
              {/* Right List */}
              <div className="lg:w-2/3 space-y-4">
                {dailyGoalsData.map((goal, i) => {
                  const target = examGoal?.dailyGoalConfig?.[goal.key]?.value || defaultDailyGoalConfig[goal.key].value;
                  const enabled = examGoal?.dailyGoalConfig?.[goal.key]?.enabled ?? defaultDailyGoalConfig[goal.key].enabled;
                  if (!enabled) return null;
                  return (
                    <div key={i} className="flex items-center gap-4">
                      <div className="w-3 h-3 rounded-full bg-slate-200"></div>
                      <div className="w-20 text-sm font-bold text-slate-700">{goal.label}</div>
                      <div className="flex-1">
                        <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-500 rounded-full" style={{ width: `${target > 0 ? (goal.current / target) * 100 : 0}%` }}></div>
                        </div>
                      </div>
                      <div className="w-20 text-right text-sm font-bold text-slate-700">
                        {goal.current}/{target} <span className="text-xs font-normal text-slate-500">{goal.unit}</span>
                      </div>
                    </div>
                  );
                })}
    
                <div className="pt-4 mt-6 border-t border-slate-100">
                  <button 
                    onClick={() => setIsDailyGoalModalOpen(true)}
                    className="w-full flex items-center justify-between text-sm font-medium text-slate-600 hover:text-blue-600 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <Settings className="w-4 h-4" /> Cài đặt mục tiêu hằng ngày
                    </div>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </section>
      <DailyGoalModal
        isOpen={isDailyGoalModalOpen}
        onClose={() => setIsDailyGoalModalOpen(false)}
        initialConfig={examGoal?.dailyGoalConfig || defaultDailyGoalConfig}
        onSave={handleSaveDailyGoalConfig}
      />
    </div>
  );
}
