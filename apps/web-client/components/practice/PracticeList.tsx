"use client";

import { SkillPracticePage } from "@/components/practice/SkillPracticePage";

const PARTS = { listening: [1, 2, 3, 4], reading: [5, 6, 7] };

/** Trang luyện Reading (Listening có trang riêng vì thêm Nghe chép và luyện theo dạng câu): tab Part 5–7 */
export function PracticeList({ skill }: { skill: "listening" | "reading" }) {
  return <SkillPracticePage skill={skill} parts={PARTS[skill]} />;
}
