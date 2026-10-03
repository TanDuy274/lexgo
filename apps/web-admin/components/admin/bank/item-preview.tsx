"use client";

import { Check } from "lucide-react";
import { DIFFICULTY_LABELS, markdownImages, plainText, type Topic } from "@/lib/content";
import { cn } from "@/lib/utils";

type PreviewChoice = { id?: string; label: string; content: string; isCorrect?: boolean };
export type PreviewQuestion = {
  id: string;
  content?: string | null;
  imageUrl?: string | null;
  audioUrl?: string | null;
  difficulty?: string | null;
  grammarTopics?: Topic[];
  vocabTopics?: Topic[];
  choices?: PreviewChoice[];
};
export type PreviewGroup = {
  content?: string | null;
  transcript?: string | null;
  audioUrl?: string | null;
  imageUrl?: string | null;
  documents?: { type: string; content: string }[] | null;
};

/** Bảng markdown (lịch, biểu mẫu, đầu e-mail) → mỗi hàng một dòng, các ô cách nhau bằng "·" */
function readableTables(text: string) {
  return text
    .split("\n")
    .filter((l) => !/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(l))
    .map((l) =>
      /^\s*\|.*\|\s*$/.test(l)
        ? l
            .trim()
            .slice(1, -1)
            .split("|")
            .map((c) => c.trim())
            .filter(Boolean)
            .reduce((s, c, i) => (i === 0 ? c : s + (s.endsWith(":") ? " " : " · ") + c), "")
        : l,
    )
    .join("\n");
}

/** Xem nội dung một câu lẻ hoặc một nhóm câu như người soạn cần kiểm tra: media, văn bản, đáp án đúng. */
export function ItemPreview({
  group,
  questions,
  className,
}: {
  group?: PreviewGroup | null;
  questions: PreviewQuestion[];
  className?: string;
}) {
  const images = [
    group?.imageUrl,
    ...markdownImages(group?.content),
  ].filter(Boolean) as string[];
  const docs = group?.documents?.length
    ? group.documents
    : group
      ? [{ type: "", content: group.content || group.transcript || "" }]
      : [];

  return (
    <div className={cn("grid gap-3", group && "lg:grid-cols-[1.1fr_1fr]", className)}>
      {group && (
        <div className="flex flex-col gap-2 rounded-lg border bg-card p-3 text-[13px] leading-5">
          {group.audioUrl && <audio controls preload="none" src={group.audioUrl} className="h-9 w-full" />}
          {images.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="" className="max-h-56 w-fit rounded-md border object-contain" />
          ))}
          {/* Màn hẹp: khung cuộn; màn rộng (2 cột): hiện đủ đoạn văn cạnh câu hỏi */}
          <div className="flex max-h-80 flex-col gap-3 overflow-y-auto lg:max-h-none lg:overflow-visible">
            {docs.map((d, i) => (
              <div key={i} className="flex flex-col gap-1">
                {docs.length > 1 && (
                  <span className="text-xs font-bold text-muted-foreground">
                    Văn bản {i + 1}
                    {d.type ? ` · ${d.type}` : ""}
                  </span>
                )}
                <p className="m-0 whitespace-pre-line">
                  {readableTables(plainText(d.content)) || (
                    <span className="text-muted-foreground">Chưa có nội dung đoạn văn / transcript.</span>
                  )}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-2">
        {questions.map((q, i) => {
          // Ảnh gắn với câu lẻ là ảnh Part 1: hiện đen trắng như học viên thấy
          const img = q.imageUrl || markdownImages(q.content)[0];
          const topics = [...(q.grammarTopics ?? []), ...(q.vocabTopics ?? [])];
          return (
            <div key={q.id} className="flex flex-col gap-2 rounded-lg border bg-card p-3 text-[13px]">
              <div className="flex gap-2">
                {group && <b className="tabular-nums">{i + 1}.</b>}
                <span className="min-w-0 flex-1">{plainText(q.content) || (img ? "" : "—")}</span>
              </div>
              {img && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={img} alt="" className="max-h-48 w-fit rounded-md border object-contain grayscale" />
              )}
              {q.audioUrl && <audio controls preload="none" src={q.audioUrl} className="h-9 w-full" />}
              {!!q.choices?.length && (
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {[...q.choices]
                    .sort((a, b) => a.label.localeCompare(b.label))
                    .map((c) => (
                      <li
                        key={c.id ?? c.label}
                        className={cn(
                          "flex items-start gap-1.5 rounded-md px-2 py-1",
                          c.isCorrect && "bg-success/10 font-medium",
                        )}
                      >
                        <b className="w-4 shrink-0">{c.label}</b>
                        <span className="min-w-0 flex-1">{plainText(c.content) || "(đọc trong audio)"}</span>
                        {c.isCorrect && <Check className="mt-0.5 size-3.5 shrink-0 text-success" />}
                      </li>
                    ))}
                </ul>
              )}
              {(q.difficulty || topics.length > 0) && (
                <span className="text-xs text-muted-foreground">
                  {[q.difficulty && DIFFICULTY_LABELS[q.difficulty], ...topics.map((t) => t.name)]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
