"use client";

import { useState, useEffect } from "react";
import {
  Search,
  Filter,
  Sparkles,
  ChevronRight,
  Loader2,
  Headphones,
  BookOpen,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api";

import type { Test } from "@/types/practice";
import { TestCard } from "@/components/practice/full-test/TestCard";

export function PracticeList({ skill }: { skill: "listening" | "reading" }) {
  const router = useRouter();
  const [tests, setTests] = useState<Test[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [series, setSeries] = useState<string>("all");

  useEffect(() => {
    async function fetchTests() {
      try {
        const res = await apiFetch(
          `/api/content-svc/tests?type=part_practice&skill=${skill}&limit=50`,
        );
        if (res.ok) {
          const json = await res.json();
          const mappedTests: Test[] = (json.data || []).map((t: any) => ({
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
          }));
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

  const filtered = tests.filter(
    (t) =>
      (series === "all" || t.series === series) &&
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
              {tests.length} bài tập · Ôn luyện từng phần
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="gap-1 border-accent/40 bg-accent/10"
            >
              <Sparkles className="h-3 w-3 text-accent" /> AI Gợi ý bài học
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
              placeholder="Tìm bài tập theo tên..."
              className="h-9 border-transparent bg-muted/60 pl-9 focus-visible:bg-background"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-muted-foreground" />
            {["all", "Part 1", "Part 2", "Part 5", "Part 7"].map((s) => (
              <button
                key={s}
                onClick={() => setSeries(s)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-medium transition",
                  series === s
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background hover:border-primary/40",
                )}
              >
                {s === "all" ? "Tất cả Part" : s}
              </button>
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
            <p>Không tìm thấy bài tập nào.</p>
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
