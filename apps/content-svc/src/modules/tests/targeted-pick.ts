/**
 * Chọn câu cho bài luyện điểm yếu (POST /tests/generate-targeted).
 * Câu thuộc cùng đoạn văn / hội thoại (P3, P4, P6, P7) là MỘT mục, lấy trọn nhóm, không tách lẻ.
 */

export type TargetedCandidate = {
  id: string;
  passageId: string | null;
  groupOrder: number | null;
  difficulty: string | null;
};

export type TargetedUnit = {
  key: string;
  questionIds: string[];
  difficulty: string | null;
};

// Thứ tự ưu tiên bù độ khó lân cận khi không đủ câu đúng độ khó yêu cầu (N).
export const DIFFICULTY_NEIGHBORS: Record<string, string[]> = {
  easy: ['easy', 'medium', 'hard'],
  medium: ['medium', 'easy', 'hard'],
  hard: ['hard', 'medium', 'easy'],
};

/** Gom câu thành mục: câu lẻ là 1 mục, câu cùng passage là 1 mục (theo group_order). */
export function toUnits(cands: TargetedCandidate[]): TargetedUnit[] {
  const groups = new Map<string, TargetedCandidate[]>();
  const units: TargetedUnit[] = [];
  for (const c of cands) {
    if (!c.passageId) {
      units.push({ key: c.id, questionIds: [c.id], difficulty: c.difficulty });
      continue;
    }
    const g = groups.get(c.passageId);
    if (g) g.push(c);
    else groups.set(c.passageId, [c]);
  }
  for (const [passageId, qs] of groups) {
    qs.sort((a, b) => (a.groupOrder ?? 99) - (b.groupOrder ?? 99));
    units.push({
      key: passageId,
      questionIds: qs.map((q) => q.id),
      difficulty: qs[0].difficulty,
    });
  }
  return units;
}

/**
 * Xáo ngẫu nhiên, ưu tiên đúng độ khó rồi tới độ khó lân cận, lấy trọn mục cho tới `limit` câu.
 * Không vượt `limit` (nhóm không vừa thì bỏ qua, thử nhóm nhỏ hơn); riêng khi chưa lấy được câu nào
 * mà mọi nhóm đều lớn hơn `limit` thì vẫn lấy 1 nhóm, để bài không rỗng.
 */
export function pickTargeted(
  cands: TargetedCandidate[],
  limit: number,
  difficulty?: string,
  random: () => number = Math.random,
): string[] {
  const units = toUnits(cands);
  // Fisher–Yates
  for (let i = units.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [units[i], units[j]] = [units[j], units[i]];
  }
  const order = difficulty ? DIFFICULTY_NEIGHBORS[difficulty] : undefined;
  if (order) {
    const rank = (u: TargetedUnit) => {
      const r = order.indexOf(u.difficulty ?? '');
      return r === -1 ? order.length : r; // không rõ độ khó → cuối cùng
    };
    units.sort((a, b) => rank(a) - rank(b)); // sort ổn định → giữ thứ tự ngẫu nhiên trong cùng hạng
  }

  const picked: string[] = [];
  for (const u of units) {
    if (picked.length >= limit) break;
    if (picked.length + u.questionIds.length <= limit) {
      picked.push(...u.questionIds);
    }
  }
  if (picked.length === 0 && units.length > 0) {
    picked.push(...units[0].questionIds);
  }
  return picked;
}
