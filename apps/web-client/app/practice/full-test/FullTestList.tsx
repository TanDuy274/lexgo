"use client";

import { useState, useEffect } from "react";
import { Search, Filter, Sparkles, ChevronRight, Loader2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api";

import type { Test } from "@/types/practice";
import { TestCard } from "@/components/practice/full-test/TestCard";
import { StartTestDialog } from "@/components/practice/full-test/StartTestDialog";
export default function FullTestList() {
  const [tests, setTests] = useState<Test[]>([]);
  const [loading, setLoading] = useState(true);
  const [openTest, setOpenTest] = useState<Test | null>(null);
  const [query, setQuery] = useState("");
  const [series, setSeries] = useState<string>("all");
  const [testType, setTestType] = useState<string>("all");

  useEffect(() => {
    async function fetchTests() {
      try {
        const [fullRes, miniRes] = await Promise.all([
          apiFetch("/api/content-svc/tests?type=full_test&limit=50"),
          apiFetch("/api/content-svc/tests?type=mini_test&limit=50")
        ]);
        
        let fetchedData: any[] = [];
        if (fullRes.ok) {
          const json = await fullRes.json();
          fetchedData = [...fetchedData, ...(json.data || [])];
        }
        if (miniRes.ok) {
          const json = await miniRes.json();
          fetchedData = [...fetchedData, ...(json.data || [])];
        }

        // Sắp xếp giảm dần theo thời gian tạo
        fetchedData.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

        const mappedTests: Test[] = fetchedData.map((t: any) => ({
          id: t.id,
          title: t.title,
          series: "ETS", // Fallback since API doesn't return series yet
          year: new Date(t.createdAt).getFullYear(),
          difficulty: t.difficulty || "medium",
          totalQuestions: t.totalQuestions,
          durationMinutes: t.durationMinutes,
          attempts: Math.floor(Math.random() * 5000) + 1000,
          rating: 4.8,
          isNew: true,
          type: t.type,
        }));
        setTests(mappedTests);
      } catch (error) {
        console.error("Failed to fetch tests:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchTests();
  }, []);

  const filtered = tests.filter(
    (t) =>
      (series === "all" || t.series === series) &&
      (testType === "all" || t.type === testType || (testType === "mini_test" && t.type !== "full_test")) &&
      (query === "" || t.title.toLowerCase().includes(query.toLowerCase())),
  );

  return (
    <AppShell>
      <div className="mx-auto max-w-350 p-4 sm:p-6 lg:p-8">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Luyện tập</span>
              <ChevronRight className="h-3 w-3" />
              <span>Ngân hàng đề TOEIC</span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold sm:text-3xl">
              Ngân hàng đề TOEIC
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {tests.length} đề thi · Cập nhật theo bộ ETS, Economy, Hackers
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="gap-1 border-accent/40 bg-accent/10"
            >
              <Sparkles className="h-3 w-3 text-accent" /> AI đề xuất ETS 2024 ·
              Test 1
            </Badge>
          </div>
        </div>

        {/* Filters */}
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3">
          <div className="relative min-w-55 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm đề theo tên, năm, bộ sách…"
              className="h-9 border-transparent bg-muted/60 pl-9 focus-visible:bg-background"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-muted-foreground" />
            {["all", "ETS", "Economy", "Hackers"].map((s) => (
              <Button
                key={s}
                variant={series === s ? "default" : "outline"}
                size="sm"
                onClick={() => setSeries(s)}
                className="h-8 rounded-full text-xs font-medium"
              >
                {s === "all" ? "Tất cả" : s}
              </Button>
            ))}
            <div className="h-6 w-px bg-border mx-2" />
            {[
              { id: "all", label: "Tất cả loại" },
              { id: "full_test", label: "Full Test (200 câu)" },
              { id: "mini_test", label: "Mini Test / Rút gọn" },
            ].map((type) => (
              <Button
                key={type.id}
                variant={testType === type.id ? "default" : "outline"}
                size="sm"
                onClick={() => setTestType(type.id)}
                className="h-8 rounded-full text-xs font-medium"
              >
                {type.label}
              </Button>
            ))}
          </div>
        </div>

        {/* Test grid */}
        {loading ? (
          <div className="flex h-40 items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center text-muted-foreground">
            <p>Không tìm thấy đề thi nào phù hợp.</p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((t) => (
              <TestCard key={t.id} test={t} onClick={() => setOpenTest(t)} />
            ))}
          </div>
        )}
      </div>

      <StartTestDialog test={openTest} onClose={() => setOpenTest(null)} />
    </AppShell>
  );
}
