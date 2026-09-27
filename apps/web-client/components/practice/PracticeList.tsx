"use client";

import { useState, useEffect } from "react";
import {
  Search,
  Filter,
  ChevronRight,
  Loader2,
  Headphones,
  BookOpen,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api";
import { fetchMyTestStats, isRecentlyCreated } from "@/lib/attempt-stats";

import type { Test } from "@/types/practice";
import { TestCard } from "@/components/practice/full-test/TestCard";

/** Đề thi như content-svc trả về (các trường trang này dùng) */
type ApiTest = {
  id: string;
  title: string;
  createdAt: string;
  difficulty?: string;
  totalQuestions: number;
  durationMinutes: number;
};

export function PracticeList({ skill }: { skill: "listening" | "reading" }) {
  const router = useRouter();
  const [tests, setTests] = useState<Test[]>([]);
  // Đề luyện nhiều Part của cùng kỹ năng (mini_test, admin tạo "Đề luyện Nghe/Đọc")
  const [miniTests, setMiniTests] = useState<Test[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [part, setPart] = useState<"all" | number>("all");

  useEffect(() => {
    async function fetchTests() {
      try {
        const [res, miniRes, myStats] = await Promise.all([
          apiFetch(`/api/content-svc/tests?type=part_practice&skill=${skill}&limit=50`),
          apiFetch(`/api/content-svc/tests?type=mini_test&skill=${skill}&limit=50`),
          fetchMyTestStats(),
        ]);
        const toTest = (t: ApiTest): Test => ({
          id: t.id,
          title: t.title,
          year: new Date(t.createdAt).getFullYear(),
          difficulty: t.difficulty || "medium",
          totalQuestions: t.totalQuestions,
          durationMinutes: t.durationMinutes,
          myAttempts: myStats[t.id]?.count,
          bestResult: myStats[t.id]?.best ?? undefined,
          isNew: isRecentlyCreated(t.createdAt),
        });
        if (miniRes.ok) setMiniTests(((await miniRes.json()).data as ApiTest[] | undefined ?? []).map(toTest));
        if (res.ok) {
          const json = await res.json();
          const mappedTests: Test[] = (json.data || []).map((t: any) => ({
            id: t.id,
            title: t.title,
            year: new Date(t.createdAt).getFullYear(),
            difficulty: t.difficulty || "medium",
            totalQuestions: t.totalQuestions,
            durationMinutes: t.durationMinutes,
            myAttempts: myStats[t.id]?.count,
            bestResult: myStats[t.id]?.best ?? undefined,
            isNew: isRecentlyCreated(t.createdAt),
          }));
          // "Luyện Part 1 …" → "Luyện Part 7 …" thay vì theo ngày tạo
          mappedTests.sort((a, b) => a.title.localeCompare(b.title, "vi", { numeric: true }));
          setTests(mappedTests);
        }
      } catch (error) {
        console.error("Failed to fetch practice sets:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchTests();
  }, [skill]);

  // Part theo kỹ năng: Listening 1–4, Reading 5–7. API chưa trả partId của đề
  // nên lọc theo tên đề (vd "Part 5 - Incomplete Sentences").
  const partOptions = skill === "listening" ? [1, 2, 3, 4] : [5, 6, 7];
  const filtered = tests.filter(
    (t) =>
      (part === "all" || new RegExp(`part\\s*${part}\\b`, "i").test(t.title)) &&
      (query === "" || t.title.toLowerCase().includes(query.toLowerCase())),
  );

  const title =
    skill === "listening" ? "Luyện tập Listening" : "Luyện tập Reading";
  const Icon = skill === "listening" ? Headphones : BookOpen;

  return (
    <AppShell>
      <div className="mx-auto max-w-350 p-4 sm:p-6 lg:p-8">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Luyện tập</span>
              <ChevronRight className="h-3 w-3" />
              <span className="capitalize">{skill}</span>
            </div>
            <h1 className="mt-1 flex items-center gap-2 font-display text-2xl font-bold sm:text-3xl">
              <Icon className="h-6 w-6 text-primary" />
              {title}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {tests.length + miniTests.length} bài tập · Đề rút gọn và luyện từng Part
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3">
          <div className="relative min-w-55 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm bài tập theo tên..."
              className="h-9 border-transparent bg-muted/60 pl-9 focus-visible:bg-background"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-muted-foreground" />
            {(["all", ...partOptions] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPart(p)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-medium transition",
                  part === p
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background hover:border-primary/40",
                )}
              >
                {p === "all" ? "Tất cả Part" : `Part ${p}`}
              </button>
            ))}
          </div>
        </div>

        {/* Đề rút gọn nhiều Part */}
        {!loading && miniTests.length > 0 && (
          <section className="mb-6">
            <h2 className="mb-3 font-display text-lg font-bold">Đề rút gọn</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {miniTests
                .filter((t) => query === "" || t.title.toLowerCase().includes(query.toLowerCase()))
                .map((t) => (
                  <TestCard key={t.id} test={t} onClick={() => router.push(`/exam/${t.id}?mode=practice&scope=all`)} />
                ))}
            </div>
          </section>
        )}

        {/* Luyện theo Part */}
        {!loading && miniTests.length > 0 && <h2 className="mb-3 font-display text-lg font-bold">Theo Part</h2>}
        {loading ? (
          <div className="flex h-40 items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center text-muted-foreground">
            <p>
              {tests.length === 0
                ? `Chưa có bài luyện ${skill === "listening" ? "Listening" : "Reading"} nào được xuất bản.`
                : "Không có bài tập nào khớp bộ lọc."}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((t) => (
              <TestCard
                key={t.id}
                test={t}
                onClick={() =>
                  router.push(`/exam/${t.id}?mode=practice&scope=all`)
                }
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
