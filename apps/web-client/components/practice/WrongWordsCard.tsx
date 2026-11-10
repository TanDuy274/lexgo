"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BookmarkPlus, Check, Loader2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { quickSaveWord } from "@/lib/vocab-api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type WrongWord = {
  id: string;
  word: string;
  partOfSpeech: string | null;
  meaningVi: string | null;
  nQuestions: number;
};

/**
 * Từ vựng trong các câu học viên làm sai (FR-16): từ kho chung có mặt trong câu / phương án / đoạn văn,
 * lưu một lần cả danh sách vào Sổ tay để ôn theo lặp lại ngắt quãng.
 */
export function WrongWordsCard({ questionIds }: { questionIds: string[] }) {
  const [words, setWords] = useState<WrongWord[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(0);
  const [error, setError] = useState("");
  const key = questionIds.join(",");

  useEffect(() => {
    if (!key) return;
    apiFetch("/api/content-svc/vocabulary/from-questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: key.split(",") }),
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((w: WrongWord[]) => setWords(w))
      .catch(() => setWords([]));
  }, [key]);

  if (!words?.length) return null;

  const saveAll = async () => {
    setSaving(true);
    setError("");
    let ok = 0;
    for (const w of words) {
      try {
        await quickSaveWord({
          word: w.word,
          partOfSpeech: w.partOfSpeech ?? undefined,
          meaningVi: w.meaningVi ?? undefined,
        });
        ok++;
      } catch {
        // Bỏ qua từ lỗi, lưu tiếp các từ còn lại
      }
    }
    setSaved(ok);
    if (ok < words.length) setError(`Có ${words.length - ok} từ chưa lưu được.`);
    setSaving(false);
  };

  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Từ vựng trong các câu bạn làm sai</h2>
          {saved > 0 ? (
            <Button
              variant="outline"
              size="sm"
              render={<Link href="/library/vocab" />}
              nativeButton={false}
            >
              <Check />
              Đã lưu {saved} từ · Mở sổ tay
            </Button>
          ) : (
            <Button size="sm" onClick={saveAll} disabled={saving}>
              {saving ? <Loader2 className="animate-spin" /> : <BookmarkPlus />}
              Lưu tất cả vào sổ tay
            </Button>
          )}
        </div>
        <ul className="flex flex-wrap gap-2">
          {words.map((w) => (
            <li
              key={w.id}
              className="rounded-md border px-2.5 py-1 text-sm"
              title={w.meaningVi ?? undefined}
            >
              <b>{w.word}</b>
              {w.meaningVi && (
                <span className="text-muted-foreground"> · {w.meaningVi}</span>
              )}
            </li>
          ))}
        </ul>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
