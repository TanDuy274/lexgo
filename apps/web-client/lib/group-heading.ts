/**
 * Câu dẫn nhóm câu theo vị trí trong đề (docs/chuan_de_toeic_lr.md §3, §4b): số câu không lưu trong
 * nội dung mà ghép từ số câu thật + loại văn bản / bài nghe:
 *   Questions 131–134 refer to the following announcement.
 *   Questions 176–180 refer to the following pamphlet and e-mail.
 *   Questions 41–43 refer to the following conversation with three speakers.
 */
export type HeadingInfo = {
  partCode: string;
  /** label_en của loại nhóm (bài nghe, văn bản đơn) */
  typeLabel?: string | null;
  /** label_en của từng văn bản (Part 6/7), theo thứ tự */
  documentLabels?: string[];
  speakerCount?: number | null;
  hasGraphic?: boolean;
};

/** "e-mail","e-mail","article" → "e-mails and article"; 3 loại → "a, b, and c" */
function joinLabels(labels: string[]): string {
  const runs: { label: string; n: number }[] = [];
  for (const l of labels) {
    const last = runs[runs.length - 1];
    if (last && last.label === l) last.n++;
    else runs.push({ label: l, n: 1 });
  }
  const words = runs.map((r) => (r.n > 1 ? `${r.label}s` : r.label));
  if (words.length <= 1) return words[0] ?? "";
  if (words.length === 2) return `${words[0]} and ${words[1]}`;
  return `${words.slice(0, -1).join(", ")}, and ${words[words.length - 1]}`;
}

export function groupHeading(
  info: HeadingInfo,
  numbers: number[],
): string | null {
  const part = info.partCode.replace("part_", "P");
  if (!["P3", "P4", "P6", "P7"].includes(part) || numbers.length === 0)
    return null;
  const first = Math.min(...numbers);
  const last = Math.max(...numbers);
  const range =
    first === last ? `Question ${first}` : `Questions ${first}–${last}`;

  let what: string;
  if (part === "P3" || part === "P4") {
    what = info.typeLabel || (part === "P3" ? "conversation" : "talk");
    if (part === "P3" && info.speakerCount === 3)
      what += " with three speakers";
    // Chưa lưu loại graphic (bảng, bản đồ…) → ghi chung "graphic"
    if (info.hasGraphic) what += " and graphic";
  } else {
    const docs = (info.documentLabels ?? []).filter(Boolean);
    what = docs.length
      ? joinLabels(docs)
      : info.typeLabel || "text";
  }
  return `${range} refer to the following ${what}.`;
}
