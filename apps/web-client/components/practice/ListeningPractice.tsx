"use client";

import { useState } from "react";
import { ChevronRight, Headphones, Loader2, PenLine, Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { EmptyState } from "@/components/lexgo/empty-state";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TestCard } from "@/components/practice/full-test/TestCard";
import { usePracticeTests } from "@/hooks/use-practice-tests";
import { partLabel } from "@/lib/toeic";
import type { Test } from "@/types/practice";

const PARTS = [1, 2, 3, 4] as const;

/** Mô tả ngắn từng Part, hiện ở đầu tab */
const PART_HINTS: Record<number, string> = {
  1: "Nhìn tranh, chọn câu mô tả đúng nhất trong 4 câu nghe được.",
  2: "Nghe một câu hỏi hoặc câu nói, chọn câu đáp phù hợp trong 3 lựa chọn.",
  3: "Nghe hội thoại giữa 2–3 người, trả lời 3 câu hỏi cho mỗi đoạn.",
  4: "Nghe bài nói ngắn của một người, trả lời 3 câu hỏi cho mỗi bài.",
};

type Tab = "dictation" | `part-${(typeof PARTS)[number]}`;
const TABS: Tab[] = ["dictation", ...PARTS.map((p) => `part-${p}` as const)];
// Tab mở mặc định khi chưa có ?tab= (Nghe chép chưa có nội dung)
const DEFAULT_TAB: Tab = "part-1";

export function ListeningPractice() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { tests, miniTests, loading } = usePracticeTests("listening");

  // Giữ tab trên URL để quay lại từ bài làm vẫn đúng tab
  const tabParam = searchParams.get("tab") as Tab | null;
  const tab: Tab = tabParam && TABS.includes(tabParam) ? tabParam : DEFAULT_TAB;
  const setTab = (value: Tab) => {
    const q = new URLSearchParams(searchParams);
    q.set("tab", value);
    router.replace(`${pathname}?${q}`, { scroll: false });
  };

  const open = (t: Test) => router.push(`/exam/${t.id}?mode=practice&scope=all`);

  return (
    <AppShell>
      <div className="mx-auto max-w-350 p-4 sm:p-6 lg:p-8">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Luyện tập</span>
            <ChevronRight className="h-3 w-3" />
            <span>Listening</span>
          </div>
          <h1 className="mt-1 flex items-center gap-2 font-display text-2xl font-bold sm:text-3xl">
            <Headphones className="h-6 w-6 text-primary" />
            Luyện tập Listening
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Nghe chép chính tả hoặc luyện riêng từng Part 1–4
          </p>
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="gap-5">
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <TabsList className="h-11 rounded-xl bg-muted/60 p-1">
              <TabsTrigger value="dictation" className="rounded-lg px-4 text-sm data-active:shadow-sm">
                <PenLine className="mr-1 h-4 w-4" /> Nghe chép
              </TabsTrigger>
              {PARTS.map((p) => (
                <TabsTrigger key={p} value={`part-${p}`} className="rounded-lg px-4 text-sm data-active:shadow-sm">
                  Part {p}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <TabsContent value="dictation" className="mt-0">
            <div className="rounded-2xl border bg-card p-6">
              <EmptyState
                icon={PenLine}
                message="Chế độ nghe chép chính tả đang được xây dựng. Trong lúc chờ, bạn có thể luyện từng Part ở các tab bên cạnh."
              />
            </div>
          </TabsContent>

          {PARTS.map((p) => (
            <TabsContent key={p} value={`part-${p}`} className="mt-0">
              <PartPanel
                part={p}
                loading={loading}
                tests={tests.filter((t) => t.parts?.includes(p))}
                miniTests={miniTests.filter((t) => t.parts?.includes(p))}
                onOpen={open}
              />
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </AppShell>
  );
}

function PartPanel({
  part,
  loading,
  tests,
  miniTests,
  onOpen,
}: {
  part: number;
  loading: boolean;
  tests: Test[];
  miniTests: Test[];
  onOpen: (t: Test) => void;
}) {
  const [query, setQuery] = useState("");
  const match = (t: Test) => query === "" || t.title.toLowerCase().includes(query.toLowerCase());
  const shown = tests.filter(match);
  const shownMini = miniTests.filter(match);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">{partLabel(part)}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{PART_HINTS[part]}</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm bài tập theo tên..."
            className="h-10 pl-9"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex h-40 items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          {shown.length === 0 ? (
            <div className="flex h-32 items-center justify-center rounded-2xl border border-dashed text-sm text-muted-foreground">
              {tests.length === 0
                ? `Chưa có bài luyện Part ${part} nào được xuất bản.`
                : "Không có bài tập nào khớp từ khoá."}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {shown.map((t) => (
                <TestCard key={t.id} test={t} onClick={() => onOpen(t)} />
              ))}
            </div>
          )}

          {/* Đề rút gọn nhiều Part có chứa Part này */}
          {shownMini.length > 0 && (
            <section>
              <h3 className="font-display text-base font-bold">Đề rút gọn có Part {part}</h3>
              <p className="mb-3 mt-0.5 text-sm text-muted-foreground">
                Làm liền nhiều Part Listening như một đề ngắn.
              </p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {shownMini.map((t) => (
                  <TestCard key={t.id} test={t} onClick={() => onOpen(t)} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
