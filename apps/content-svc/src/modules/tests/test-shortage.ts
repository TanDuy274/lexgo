/**
 * Phần còn thiếu của một đề so với khung, tách thành các lô sinh câu (tạo đề bằng AI, docs/phan_tich_sinh_bang_ai.md §7).
 * Trình dựng đề gửi danh sách này cho ai-svc `POST /generate/batch` thành một đợt nhiều lô. Hàm thuần.
 *
 * - Part câu lẻ: số câu thiếu. Part nhóm câu: số nhóm thiếu.
 * - Full test: P3 cần 3 nhóm có hình, P4 cần 2; P7 cần 10 bài đơn (tổng 29 câu), 2 bộ đôi, 3 bộ ba
 *   (docs/chuan_de_toeic_lr.md §2), cùng cách đếm với Tự lấp.
 */
import type { PartCode, PartProgress } from './test-blueprint';

export type MissingLot = {
  part: PartCode;
  /** Số câu (Part câu lẻ) hoặc số nhóm cần sinh */
  units: number;
  /** P3/P4: nhóm có hình */
  graphic?: boolean;
  /** P7: bài đơn / bộ đôi / bộ ba */
  p7Format?: 'single' | 'double' | 'triple';
  /** P7 bài đơn: số câu mỗi bài */
  questionsPerGroup?: number;
};

const GRAPHIC_PER_TEST: Partial<Record<PartCode, number>> = { P3: 3, P4: 2 };

/** Chia `questions` câu thành `groups` bài đơn 2–4 câu, gộp theo cỡ bài: [[cỡ, số bài], …] */
export function splitSingles(
  groups: number,
  questions: number,
): [number, number][] {
  if (groups <= 0) return [];
  const total = Math.min(4 * groups, Math.max(2 * groups, questions));
  const base = Math.floor(total / groups);
  const bigger = total - base * groups; // số bài lớn hơn base 1 câu
  return (
    [
      [base + 1, bigger],
      [base, groups - bigger],
    ] as [number, number][]
  ).filter(([size, n]) => n > 0 && size >= 2 && size <= 4);
}

export function testShortage(
  test: { type: string },
  parts: PartProgress[],
): MissingLot[] {
  const isFull = test.type === 'full_test';
  const out: MissingLot[] = [];
  for (const p of parts) {
    const isGroup = p.unit === 'group';
    const missing = isGroup
      ? (p.target.groups ?? 0) - p.current.groups
      : (p.target.questions ?? 0) - p.current.questions;
    if (missing <= 0) continue;

    if (p.code === 'P7') {
      const singles = p.items.filter((x) => x.size < 5);
      const multis = p.items.filter((x) => x.size === 5);
      if (isFull) {
        const doubles = 2 - multis.filter((x) => x.documents === 2).length;
        const triples = 3 - multis.filter((x) => x.documents !== 2).length;
        const singleQuestions = 29 - singles.reduce((s, x) => s + x.size, 0);
        for (const [size, n] of splitSingles(
          10 - singles.length,
          singleQuestions,
        ))
          out.push({
            part: 'P7',
            units: n,
            p7Format: 'single',
            questionsPerGroup: size,
          });
        if (doubles > 0)
          out.push({ part: 'P7', units: doubles, p7Format: 'double' });
        if (triples > 0)
          out.push({ part: 'P7', units: triples, p7Format: 'triple' });
      } else {
        const left = (p.target.questions ?? missing * 3) - p.current.questions;
        for (const [size, n] of splitSingles(missing, left))
          out.push({
            part: 'P7',
            units: n,
            p7Format: 'single',
            questionsPerGroup: size,
          });
      }
      continue;
    }

    const graphicNeed = isFull ? (GRAPHIC_PER_TEST[p.code] ?? 0) : 0;
    const graphicHave = p.items.filter((x) =>
      x.formats.includes('graphic'),
    ).length;
    const graphic = Math.min(missing, Math.max(0, graphicNeed - graphicHave));
    if (graphic > 0) out.push({ part: p.code, units: graphic, graphic: true });
    if (missing - graphic > 0)
      out.push({ part: p.code, units: missing - graphic });
  }
  return out;
}
