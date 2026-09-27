'use client';

import { useEffect, useState } from "react";
import Link from "next/link";
import { 
  BookOpen, 
  FileQuestion, 
  FileText, 
  Sparkles, 
  BrainCircuit, 
  Layers, 
  ArrowRight, 
  Plus, 
  CheckCircle2, 
  Clock, 
  AlertCircle,
  BookMarked
} from "lucide-react";
import { fetchApi } from "@/lib/api";

interface StatsData {
  testsCount: number;
  questionsCount: number;
  passagesCount: number;
  vocabCount: number;
  kbCount: number;
}

interface RecentTest {
  id: string;
  title: string;
  code: string;
  status: string;
  durationMinutes: number;
  totalQuestions: number;
  createdAt: string;
}

export default function DashboardPage() {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<StatsData>({
    testsCount: 0,
    questionsCount: 0,
    passagesCount: 0,
    vocabCount: 0,
    kbCount: 0,
  });
  const [recentTests, setRecentTests] = useState<RecentTest[]>([]);

  useEffect(() => {
    async function loadDashboardData() {
      setLoading(true);
      try {
        const [tRes, qRes, pRes, vRes, kbRes, recentTRes] = await Promise.allSettled([
          fetchApi("/content-svc/tests?limit=1"),
          fetchApi("/content-svc/questions?limit=1"),
          fetchApi("/content-svc/passages?limit=1"),
          fetchApi("/content-svc/vocabulary?limit=1"),
          fetchApi("/content-svc/internal/knowledge-base"),
          fetchApi("/content-svc/tests?limit=5"),
        ]);

        const getCount = (res: PromiseSettledResult<any>) => {
          if (res.status === "fulfilled" && res.value) {
            return res.value.meta?.total ?? res.value.data?.length ?? (Array.isArray(res.value) ? res.value.length : 0);
          }
          return 0;
        };

        setStats({
          testsCount: getCount(tRes),
          questionsCount: getCount(qRes),
          passagesCount: getCount(pRes),
          vocabCount: getCount(vRes),
          kbCount: getCount(kbRes),
        });

        if (recentTRes.status === "fulfilled" && recentTRes.value) {
          const list = recentTRes.value.data || (Array.isArray(recentTRes.value) ? recentTRes.value : []);
          setRecentTests(list.slice(0, 5));
        }
      } catch (error) {
        console.error("Error loading dashboard stats:", error);
      } finally {
        setLoading(false);
      }
    }

    loadDashboardData();
  }, []);

  const statCards = [
    {
      name: "Tổng đề thi",
      value: stats.testsCount,
      icon: BookOpen,
      color: "text-blue-600",
      bg: "bg-blue-50/80 border-blue-100",
      href: "/dashboard/content/tests",
      unit: "bộ đề",
    },
    {
      name: "Tổng câu hỏi",
      value: stats.questionsCount,
      icon: FileQuestion,
      color: "text-purple-600",
      bg: "bg-purple-50/80 border-purple-100",
      href: "/dashboard/content/questions",
      unit: "câu hỏi",
    },
    {
      name: "Kho đoạn văn",
      value: stats.passagesCount,
      icon: FileText,
      color: "text-amber-600",
      bg: "bg-amber-50/80 border-amber-100",
      href: "/dashboard/content/questions?part=P7",
      unit: "bài đọc/nghe",
    },
    {
      name: "Bộ từ vựng",
      value: stats.vocabCount,
      icon: BookMarked,
      color: "text-emerald-600",
      bg: "bg-emerald-50/80 border-emerald-100",
      href: "/dashboard/content/vocabulary",
      unit: "từ vựng",
    },
    {
      name: "Knowledge Base",
      value: stats.kbCount,
      icon: BrainCircuit,
      color: "text-indigo-600",
      bg: "bg-indigo-50/80 border-indigo-100",
      href: "/dashboard/knowledge-base",
      unit: "quy tắc RAG",
    },
  ];

  const quickActions = [
    {
      title: "Tạo Đề Thi Mới",
      desc: "Tạo đề thi TOEIC mới, thiết lập cấu trúc và câu hỏi",
      icon: Plus,
      color: "bg-blue-600 text-white hover:bg-blue-700",
      href: "/dashboard/content/tests",
    },
    {
      title: "Sinh Câu Hỏi AI",
      desc: "Sử dụng Gemini AI để sinh tự động câu hỏi TOEIC theo Part",
      icon: Sparkles,
      color: "bg-purple-600 text-white hover:bg-purple-700",
      href: "/dashboard/content/questions/generate-ai",
    },
    {
      title: "Quản lý Taxonomy",
      desc: "Cấu hình danh mục đề thi, phân loại các Part & Skill",
      icon: Layers,
      color: "bg-indigo-600 text-white hover:bg-indigo-700",
      href: "/dashboard/taxonomy",
    },
    {
      title: "Cấu hình RAG Rules",
      desc: "Cập nhật tri thức trợ lý AI tư vấn lộ trình học",
      icon: BrainCircuit,
      color: "bg-emerald-600 text-white hover:bg-emerald-700",
      href: "/dashboard/knowledge-base",
    },
  ];

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Header section */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white p-6 md:p-8 rounded-3xl shadow-lg relative overflow-hidden">
        <div className="absolute -right-10 -bottom-10 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10">
          <span className="px-3 py-1 bg-white/10 backdrop-blur-md rounded-full text-xs font-semibold text-blue-200 tracking-wide uppercase">
            LexGo Admin Control Center
          </span>
          <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight mt-2">
            Chào mừng trở lại, Admin!
          </h2>
          <p className="mt-1 text-sm text-blue-200/80 max-w-xl">
            Hệ thống đang quản lý kho dữ liệu luyện thi TOEIC tự động hóa
          </p>
        </div>
        <div className="flex gap-3 relative z-10">
          <Link
            href="/dashboard/content/tests"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-500 hover:bg-blue-600 text-white font-medium text-sm rounded-xl transition-all shadow-md hover:shadow-blue-500/25 active:scale-95"
          >
            <Plus className="w-4 h-4" />
            Tạo Đề Thi
          </Link>
          <Link
            href="/dashboard/content/questions/generate-ai"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 font-medium text-sm rounded-xl border border-purple-400/30 backdrop-blur-md transition-all active:scale-95"
          >
            <Sparkles className="w-4 h-4 text-purple-300" />
            Sinh câu hỏi bằng AI
          </Link>
        </div>
      </div>

      {/* Stats Cards */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <span className="w-2.5 h-2.5 bg-blue-600 rounded-full animate-pulse" />
            Tổng quan dữ liệu kho nội dung
          </h3>
          <span className="text-xs text-gray-500">Cập nhật realtime từ Content Service</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {statCards.map((stat, idx) => (
            <Link
              key={idx}
              href={stat.href}
              className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100 flex flex-col justify-between hover:shadow-md hover:border-gray-200 transition-all group relative overflow-hidden"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-gray-500">{stat.name}</span>
                <div className={`p-2 rounded-xl border ${stat.bg} group-hover:scale-110 transition-transform`}>
                  <stat.icon className={`w-5 h-5 ${stat.color}`} />
                </div>
              </div>

              <div>
                {loading ? (
                  <div className="h-8 w-20 bg-gray-100 rounded-lg animate-pulse my-1" />
                ) : (
                  <div className="flex items-baseline gap-1.5">
                    <p className="text-2xl font-extrabold text-gray-900 tracking-tight">
                      {stat.value.toLocaleString('vi-VN')}
                    </p>
                    <span className="text-xs text-gray-400 font-medium">{stat.unit}</span>
                  </div>
                )}
              </div>

              <div className="mt-3 pt-2 border-t border-gray-50 flex items-center text-xs font-medium text-blue-600 group-hover:translate-x-1 transition-transform">
                Chi tiết <ArrowRight className="w-3 h-3 ml-1" />
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Quick Actions Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Quick Operations */}
        <div className="lg:col-span-2 space-y-4">
          <h3 className="text-lg font-bold text-gray-900">Thao tác nhanh</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {quickActions.map((act, i) => (
              <Link
                key={i}
                href={act.href}
                className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm hover:shadow-md hover:border-gray-200 transition-all flex flex-col justify-between group"
              >
                <div className="flex items-start gap-4">
                  <div className={`p-3 rounded-2xl shadow-sm ${act.color} transition-transform group-hover:scale-105`}>
                    <act.icon className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="font-bold text-gray-900 group-hover:text-blue-600 transition-colors">
                      {act.title}
                    </h4>
                    <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                      {act.desc}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center text-xs font-semibold text-gray-400 group-hover:text-blue-600 transition-colors">
                  Bắt đầu ngay <ArrowRight className="w-3.5 h-3.5 ml-1 group-hover:translate-x-1 transition-transform" />
                </div>
              </Link>
            ))}
          </div>

          {/* Recent Tests Table */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 mt-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h4 className="font-bold text-gray-900 text-base">Đề thi mới cập nhật</h4>
                <p className="text-xs text-gray-500">5 đề thi mới nhất trong hệ thống</p>
              </div>
              <Link
                href="/dashboard/content/tests"
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1"
              >
                Xem tất cả <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-12 bg-gray-50 rounded-xl animate-pulse" />
                ))}
              </div>
            ) : recentTests.length === 0 ? (
              <div className="text-center py-8 text-gray-400 text-sm">Chưa có đề thi nào</div>
            ) : (
              <div className="divide-y divide-gray-100">
                {recentTests.map((test) => (
                  <div key={test.id} className="py-3 flex items-center justify-between hover:bg-gray-50/50 px-2 rounded-xl transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 font-bold text-xs">
                        {test.code || "EX"}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-gray-900">{test.title}</p>
                        <div className="flex items-center gap-3 text-xs text-gray-400 mt-0.5">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" /> {test.durationMinutes ? `${test.durationMinutes} phút` : "Chưa đặt thời lượng"}
                          </span>
                          <span>•</span>
                          <span>{test.totalQuestions || 0} câu</span>
                        </div>
                      </div>
                    </div>
                    <div>
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${
                        test.status === "published"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : test.status === "draft"
                          ? "bg-amber-50 text-amber-700 border border-amber-200"
                          : "bg-gray-50 text-gray-600 border border-gray-200"
                      }`}>
                        {test.status === "published" ? (
                          <>
                            <CheckCircle2 className="w-3 h-3" /> Xuất bản
                          </>
                        ) : test.status === "draft" ? (
                          <>
                            <Clock className="w-3 h-3" /> Bản nháp
                          </>
                        ) : (
                          <>
                            <AlertCircle className="w-3 h-3" /> Lưu trữ
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 1 Col: System Info & Tips */}
        <div className="space-y-6">
          <div className="bg-gradient-to-br from-indigo-50 to-blue-50 rounded-2xl p-6 border border-indigo-100/80 shadow-sm">
            <div className="w-10 h-10 bg-indigo-600 text-white rounded-xl flex items-center justify-center mb-4 shadow-sm">
              <BrainCircuit className="w-5 h-5" />
            </div>
            <h4 className="font-bold text-indigo-950 text-base">Hệ thống RAG Rule-based</h4>
            <p className="text-xs text-indigo-900/80 mt-2 leading-relaxed">
              Trợ lý LexGo AI trong client sử dụng <b>Vector Search + RAG</b> kết hợp quy tắc kiến thức được cấu hình ở Knowledge Base để tư vấn lộ trình học TOEIC chính xác cho từng sĩ tử.
            </p>
            <div className="mt-4 pt-4 border-t border-indigo-200/50 flex justify-between items-center">
              <span className="text-xs font-semibold text-indigo-700">Trạng thái: Hoạt động tốt</span>
              <Link
                href="/dashboard/knowledge-base"
                className="text-xs font-bold text-indigo-600 hover:text-indigo-800"
              >
                Cấu hình ngay →
              </Link>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm">
            <h4 className="font-bold text-gray-900 text-sm mb-3">Quy trình nhập nội dung chuẩn</h4>
            <ol className="space-y-2.5 text-xs text-gray-600 list-decimal list-inside">
              <li className="leading-relaxed"><span className="font-medium text-gray-900">Bước 1:</span> Kiểm tra cấu trúc phần thi tại <Link href="/dashboard/taxonomy" className="text-blue-600 hover:underline">Taxonomy</Link>.</li>
              <li className="leading-relaxed"><span className="font-medium text-gray-900">Bước 2:</span> Thêm bài đọc/nghe tại <Link href="/dashboard/content/questions?part=P7" className="text-blue-600 hover:underline">Kho đoạn văn</Link>.</li>
              <li className="leading-relaxed"><span className="font-medium text-gray-900">Bước 3:</span> Soạn câu hỏi hoặc <Link href="/dashboard/content/questions/generate-ai" className="text-blue-600 hover:underline">Sinh AI</Link>.</li>
              <li className="leading-relaxed"><span className="font-medium text-gray-900">Bước 4:</span> Đóng gói thành Đề thi & bấm <b>Xuất bản</b>.</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}

