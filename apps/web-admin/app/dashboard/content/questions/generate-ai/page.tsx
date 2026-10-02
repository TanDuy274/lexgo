import { redirect } from "next/navigation";

// Trang sinh cũ đã gộp vào Kho đề thi (docs/phan_tich_sinh_bang_ai.md §4). Giữ đường dẫn cho link cũ;
// ?part=5 (số) đổi sang ?part=P5.
export default async function OldGeneratePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  const part = typeof sp.part === "string" ? sp.part : "";
  if (part) q.set("part", part.startsWith("P") ? part : `P${part}`);
  for (const k of ["topic", "count", "difficulty", "testId"]) {
    const v = sp[k];
    if (typeof v === "string" && v) q.set(k, v);
  }
  redirect(`/dashboard/content/exam-pool${q.size ? `?${q}` : ""}`);
}
