import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { fetchMyTestStats, isRecentlyCreated } from "@/lib/attempt-stats";
import type { Test } from "@/types/practice";

/** Đề thi như content-svc trả về (các trường trang luyện tập dùng) */
type ApiTest = {
  id: string;
  title: string;
  createdAt: string;
  difficulty?: string;
  totalQuestions: number;
  durationMinutes: number;
  blueprint?: { parts?: Record<string, unknown> } | null;
};

/**
 * Các Part đề phủ: đọc từ blueprint ({ parts: { P2: … } }); đề cũ không có
 * blueprint (vd "Luyện tập: Part 2" do lộ trình tạo) thì đoán từ tên đề.
 */
function partsOf(t: ApiTest): number[] {
  const keys = Object.keys(t.blueprint?.parts ?? {});
  if (keys.length > 0) {
    return keys.map((k) => Number(k.replace(/^P/i, ""))).filter((n) => n >= 1 && n <= 7);
  }
  return [...t.title.matchAll(/part\s*([1-7])\b/gi)].map((m) => Number(m[1]));
}

/** Đề luyện từng Part (part_practice) và đề rút gọn nhiều Part (mini_test) của một kỹ năng. */
export function usePracticeTests(skill: "listening" | "reading") {
  const [tests, setTests] = useState<Test[]>([]);
  // Đề luyện nhiều Part của cùng kỹ năng (mini_test, admin tạo "Đề luyện Nghe/Đọc")
  const [miniTests, setMiniTests] = useState<Test[]>([]);
  const [loading, setLoading] = useState(true);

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
          parts: partsOf(t),
          myAttempts: myStats[t.id]?.count,
          bestResult: myStats[t.id]?.best ?? undefined,
          lastAttempt: myStats[t.id]?.last ?? null,
          isNew: isRecentlyCreated(t.createdAt),
        });
        if (miniRes.ok) setMiniTests(((await miniRes.json()).data as ApiTest[] | undefined ?? []).map(toTest));
        if (res.ok) {
          const mapped = ((await res.json()).data as ApiTest[] | undefined ?? []).map(toTest);
          // "Luyện Part 1 …" → "Luyện Part 7 …" thay vì theo ngày tạo
          mapped.sort((a, b) => a.title.localeCompare(b.title, "vi", { numeric: true }));
          setTests(mapped);
        }
      } catch (error) {
        console.error("Failed to fetch practice sets:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchTests();
  }, [skill]);

  return { tests, miniTests, loading };
}
