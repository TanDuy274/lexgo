"use client";

import { useEffect, useState } from "react";
import { PenLine } from "lucide-react";
import { DictationCatalog } from "@/components/dictation/DictationCatalog";
import { ListeningFormatCards } from "@/components/practice/ListeningFormatCards";
import { SkillPracticePage } from "@/components/practice/SkillPracticePage";
import {
  fetchListeningPracticeOptions,
  type ListeningPracticeOptions,
} from "@/lib/listening-practice-api";

const PARTS = [1, 2, 3, 4];

/** Trang luyện Listening: tab Nghe chép (mặc định) + Part 1–4, mỗi Part có luyện theo dạng câu */
export function ListeningPractice() {
  // Cách luyện theo dạng câu từng Part; lỗi thì chỉ ẩn mục này, các bộ đề bên dưới vẫn dùng được
  const [options, setOptions] = useState<ListeningPracticeOptions | null>(null);
  useEffect(() => {
    fetchListeningPracticeOptions()
      .then(setOptions)
      .catch((error) =>
        console.error("Failed to fetch listening practice options:", error),
      );
  }, []);

  return (
    <SkillPracticePage
      skill="listening"
      parts={PARTS}
      extraTab={{
        value: "dictation",
        label: (
          <>
            <PenLine className="mr-1 h-4 w-4" /> Nghe chép
          </>
        ),
        content: <DictationCatalog />,
      }}
      partExtra={(p) => (
        <ListeningFormatCards
          options={
            options
              ? [
                  ...options[`P${p}` as "P1" | "P2" | "P3" | "P4"],
                  ...(p === 3 ? [options.speakers] : []),
                ]
              : []
          }
        />
      )}
    />
  );
}
