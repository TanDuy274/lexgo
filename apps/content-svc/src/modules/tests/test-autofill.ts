/**
 * Tự lấp khung đề: chọn câu / nhóm câu đã duyệt, ít được dùng nhất, đúng cấu trúc từng Part
 * (docs/chuan_de_toeic_lr.md §2). Hàm thuần: nhận ứng viên + phần còn thiếu, trả mục được chọn.
 */

export type Candidate = {
  /** id nhóm (passage) hoặc id câu lẻ */
  id: string;
  questionIds: string[];
  size: number;
  /** Số văn bản của nhóm (null = chưa khai báo, dữ liệu mẫu) */
  documents: number | null;
  /** Số đề đang dùng (ưu tiên câu ít dùng để các đề ít trùng nhau) */
  usage: number;
};

export type Need = {
  /** Số mục (câu lẻ hoặc nhóm) còn thiếu */
  items: number;
  /** Cỡ nhóm bắt buộc (P3/P4 = 3, P6 = 4) */
  size?: number;
};

/** Sắp theo mức dùng tăng dần; cùng mức thì xáo ngẫu nhiên để các lần lấp không giống hệt nhau. */
export function byLeastUsed<T extends { usage: number }>(list: T[]): T[] {
  return list
    .map((c) => ({ c, r: Math.random() }))
    .sort((a, b) => a.c.usage - b.c.usage || a.r - b.r)
    .map((x) => x.c);
}

/** Lấp Part câu lẻ hoặc Part nhóm có cỡ cố định. */
export function pickSimple(cands: Candidate[], need: Need): Candidate[] {
  const pool = need.size ? cands.filter((c) => c.size === need.size) : cands;
  return byLeastUsed(pool).slice(0, Math.max(0, need.items));
}

/**
 * Part 7 của Full test: `singles` bài đơn (2–4 câu) có tổng đúng `singleQuestions` câu,
 * `doubles` bộ đôi + `triples` bộ ba (5 câu). Nhóm 5 câu chưa khai báo số văn bản được dùng
 * cho chỗ còn thiếu (dữ liệu mẫu).
 */
export function pickPart7(
  cands: Candidate[],
  need: {
    singles: number;
    singleQuestions: number;
    doubles: number;
    triples: number;
  },
): Candidate[] {
  const chosen: Candidate[] = [];
  const multis = byLeastUsed(cands.filter((c) => c.size === 5));
  const take = (pred: (c: Candidate) => boolean, n: number) => {
    for (const c of multis) {
      if (n <= 0) break;
      if (!chosen.includes(c) && pred(c)) {
        chosen.push(c);
        n--;
      }
    }
    return n;
  };
  const doublesLeft = take((c) => c.documents === 2, need.doubles);
  const triplesLeft = take((c) => c.documents === 3, need.triples);
  take((c) => c.documents == null, doublesLeft + triplesLeft);

  // Bài đơn: tìm tổ hợp `singles` nhóm 2–4 câu có tổng đúng `singleQuestions` (ưu tiên ít dùng)
  const singles = byLeastUsed(cands.filter((c) => c.size >= 2 && c.size <= 4));
  const pick: Candidate[] = [];
  let steps = 0; // chặn tìm kiếm quá lâu khi ngân hàng lớn mà không có tổ hợp khớp
  const search = (start: number, left: number, sum: number): boolean => {
    if (++steps > 20000) return false;
    if (left === 0) return sum === need.singleQuestions;
    if (
      sum + left * 2 > need.singleQuestions ||
      sum + left * 4 < need.singleQuestions
    )
      return false;
    for (let i = start; i < singles.length; i++) {
      pick.push(singles[i]);
      if (search(i + 1, left - 1, sum + singles[i].size)) return true;
      pick.pop();
    }
    return false;
  };
  if (need.singles > 0 && !search(0, need.singles, 0)) {
    // Không đủ tổ hợp khớp tổng câu: lấy tạm theo số bài, kiểm tra publish sẽ báo lệch
    pick.splice(0, pick.length, ...singles.slice(0, need.singles));
  }
  return [...chosen, ...pick];
}
