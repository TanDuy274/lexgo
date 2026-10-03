"use client";

import { useState } from "react";

import { StockPhotoPicker } from "@/components/admin/generate/stock-photo-picker";
import { fetchApi } from "@/lib/api";
import type { ImageCredit, StockPhoto } from "@/lib/generate";
import { cn } from "@/lib/utils";
import { MediaField } from "./fields";

/**
 * Ảnh Part 1 trong trình soạn: tự tải lên hoặc chọn từ Unsplash (giống form sinh ở trang Câu cho đề thi).
 * Ảnh Unsplash dùng thẳng URL hotlink kèm ghi công, báo "download" cho Unsplash khi chọn (điều khoản Unsplash API).
 * Ảnh hiện đen trắng như học viên thấy.
 */
export function PhotoField({
  value,
  credit,
  onChange,
}: {
  value: string;
  credit: ImageCredit | null;
  onChange: (url: string, credit: ImageCredit | null) => void;
}) {
  const [source, setSource] = useState<"upload" | "stock">(credit ? "stock" : "upload");

  const pick = (photo: StockPhoto) => {
    if (photo.url === value) {
      onChange("", null);
      return;
    }
    onChange(photo.url, photo.credit);
    fetchApi("/ai-svc/generate/photos/download", {
      method: "POST",
      body: JSON.stringify({ download_location: photo.download_location }),
      silent: true,
    }).catch(() => {});
  };

  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label="Nguồn ảnh" className="flex w-fit gap-1 rounded-lg bg-muted p-1 text-sm">
        {(
          [
            ["upload", "Tải ảnh lên"],
            ["stock", "Tìm ảnh Unsplash"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={source === k}
            onClick={() => setSource(k)}
            className={cn(
              "cursor-pointer rounded-md px-3 py-1",
              source === k ? "bg-card font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {source === "upload" ? (
        <MediaField kind="image" folder="questions" grayscale value={credit ? "" : value} onChange={(v) => onChange(v, null)} />
      ) : (
        <>
          {value && credit && (
            <figure className="m-0 flex flex-col gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={value} alt="" className="max-h-48 w-fit rounded-md border object-contain grayscale" />
              <figcaption className="text-xs text-muted-foreground">
                Ảnh:{" "}
                <a href={credit.profileUrl} target="_blank" rel="noreferrer" className="underline">
                  {credit.name}
                </a>{" "}
                /{" "}
                <a href={credit.sourceUrl} target="_blank" rel="noreferrer" className="underline">
                  Unsplash
                </a>
              </figcaption>
            </figure>
          )}
          <StockPhotoPicker
            picked={value && credit ? [{ url: value, credit }] : []}
            max={1}
            onToggle={pick}
          />
        </>
      )}
    </div>
  );
}
