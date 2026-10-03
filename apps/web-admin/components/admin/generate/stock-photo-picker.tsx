"use client";

import { useState } from "react";
import { Check, Loader2, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, fetchApi } from "@/lib/api";
import type { PickedImage, StockPhoto } from "@/lib/generate";
import { cn } from "@/lib/utils";

/** Bối cảnh thường gặp của ảnh Part 1 (tìm bằng tiếng Anh cho kết quả tốt nhất) */
const SUGGESTIONS = ["office meeting", "warehouse worker", "restaurant waiter", "construction site", "airport", "street market"];

/**
 * Tìm ảnh Unsplash cho Part 1 (ai-svc GET /generate/photos, key giữ ở server). Bấm ảnh để chọn / bỏ.
 * Điều khoản Unsplash: dùng URL hotlink, ghi công tác giả + Unsplash, báo "download" khi ảnh được dùng (ai-svc làm).
 * Ảnh hiện đen trắng như học viên thấy (đề Part 1 in đen trắng), URL gốc giữ nguyên.
 */
export function StockPhotoPicker({
  picked,
  max,
  onToggle,
}: {
  picked: PickedImage[];
  max: number;
  onToggle: (photo: StockPhoto) => void;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [results, setResults] = useState<StockPhoto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async (q: string, p = 1) => {
    if (q.trim().length < 2) return;
    setLoading(true);
    setError(null);
    try {
      const res: { total: number; results: StockPhoto[] } = await fetchApi(
        `/ai-svc/generate/photos?query=${encodeURIComponent(q.trim())}&page=${p}`,
        { silent: true },
      );
      setResults((prev) => (p === 1 ? res.results : [...prev, ...res.results]));
      setTotal(res.total);
      setPage(p);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setLoading(false);
    }
  };

  const pickedUrls = new Set(picked.map((x) => x.url));

  return (
    <div className="flex flex-col gap-2">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search(query);
        }}
      >
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Bối cảnh, vd. office meeting"
          aria-label="Bối cảnh ảnh"
        />
        <Button type="submit" variant="outline" disabled={loading || query.trim().length < 2}>
          {loading ? <Loader2 className="animate-spin" /> : <Search />}
          Tìm
        </Button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            className="cursor-pointer rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => {
              setQuery(s);
              search(s);
            }}
          >
            {s}
          </button>
        ))}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {results.length > 0 && (
        <>
          <ul className="grid max-h-72 grid-cols-3 gap-1.5 overflow-y-auto">
            {results.map((p) => {
              const on = pickedUrls.has(p.url);
              // Chỉ chọn 1 ảnh (trình soạn): bấm ảnh khác là thay, không khóa lưới
              const full = max > 1 && !on && picked.length >= max;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={full}
                    aria-pressed={on}
                    title={`${p.alt} · Ảnh: ${p.credit.name} / Unsplash`}
                    onClick={() => onToggle(p)}
                    className={cn(
                      "relative block w-full cursor-pointer overflow-hidden rounded-md border-2 disabled:cursor-not-allowed disabled:opacity-40",
                      on ? "border-primary" : "border-transparent",
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.thumb} alt={p.alt} className="aspect-[4/3] w-full object-cover grayscale" />
                    {on && (
                      <span className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="size-3.5" />
                      </span>
                    )}
                    <span className="block truncate bg-card px-1 py-0.5 text-left text-[10px] text-muted-foreground">
                      {p.credit.name}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {results.length < total && (
            <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={() => search(query, page + 1)}>
              Xem thêm ảnh
            </Button>
          )}
        </>
      )}
      <p className="text-[11px] text-muted-foreground">
        Ảnh từ{" "}
        <a
          href="https://unsplash.com/?utm_source=lexgo&utm_medium=referral"
          target="_blank"
          rel="noreferrer"
          className="underline"
        >
          Unsplash
        </a>
        ; câu lưu kèm ghi công tác giả và hiện cùng ảnh khi học viên làm bài.
      </p>
    </div>
  );
}
