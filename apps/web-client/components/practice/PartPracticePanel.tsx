"use client";

import { useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { TestCard } from "@/components/practice/full-test/TestCard";
import { partLabel } from "@/lib/toeic";
import type { Test } from "@/types/practice";

const GRID = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

/**
 * Nội dung một tab Part của trang luyện Listening / Reading (dùng chung hai trang cho cùng bố cục):
 * ô tìm theo tên, phần đặc thù của kỹ năng (`children`, vd. luyện theo dạng câu Listening), bộ đề luyện Part,
 * rồi đề rút gọn có Part đó.
 */
export function PartPracticePanel({
  part,
  loading,
  tests,
  miniTests,
  onOpen,
  children,
}: {
  part: number;
  loading: boolean;
  tests: Test[];
  miniTests: Test[];
  onOpen: (t: Test) => void;
  children?: React.ReactNode;
}) {
  const [query, setQuery] = useState("");
  const match = (t: Test) =>
    query === "" || t.title.toLowerCase().includes(query.toLowerCase());
  const shown = tests.filter(match);
  const shownMini = miniTests.filter(match);

  return (
    <div className="space-y-6">
      <div className="relative w-full sm:ml-auto sm:w-72">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Tìm bài tập theo tên..."
          className="h-10 pl-9"
        />
      </div>

      {/* Ẩn khi đang tìm theo tên: ô tìm kiếm chỉ lọc các bộ đề */}
      {query === "" && children}

      {loading ? (
        <div className="flex h-40 items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          <section className="space-y-3">
            <h3 className="font-display text-base font-bold">
              Bộ đề luyện {partLabel(part)}
            </h3>
            {shown.length === 0 ? (
              <div className="flex h-32 items-center justify-center rounded-2xl border border-dashed text-sm text-muted-foreground">
                {tests.length === 0
                  ? `Chưa có bài luyện Part ${part} nào được xuất bản.`
                  : "Không có bài tập nào khớp từ khoá."}
              </div>
            ) : (
              <div className={GRID}>
                {shown.map((t) => (
                  <TestCard key={t.id} test={t} onClick={() => onOpen(t)} />
                ))}
              </div>
            )}
          </section>

          {shownMini.length > 0 && (
            <section className="space-y-3">
              <h3 className="font-display text-base font-bold">
                Đề rút gọn có Part {part}
              </h3>
              <div className={GRID}>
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
