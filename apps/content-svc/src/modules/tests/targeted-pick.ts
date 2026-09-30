/**
 * Chọn câu cho bài luyện điểm yếu (POST /tests/generate-targeted).
 * Câu thuộc cùng đoạn văn / hội thoại (P3, P4, P6, P7) là MỘT mục, lấy trọn nhóm, không tách lẻ.
 */

export type TargetedCandidate = {
  id: string;
  passageId: string | null;
  groupOrder: number | null;
  difficulty: string | null;
  /** Lần gần nhất câu này có trong bài luyện của người học (epoch ms); chưa từng có thì bỏ trống. */
  seenAt?: number | null;
};

export type TargetedUnit = {
  key: string;
  questionIds: string[];
  difficulty: string | null;
  /** Lần gần nhất một câu của mục đã có trong bài luyện của người học; 0 = chưa từng. */
  seenAt: number;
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
      units.push({
        key: c.id,
        questionIds: [c.id],
        difficulty: c.difficulty,
        seenAt: c.seenAt ?? 0,
      });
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
      seenAt: Math.max(...qs.map((q) => q.seenAt ?? 0)),
    });
  }
  return units;
}

/**
 * Xáo ngẫu nhiên rồi xếp: câu CHƯA làm trước, câu làm lâu nhất tiếp theo (kho luyện nhỏ thì các task
 * cùng chặng không bốc lại y một bộ câu); cùng mức đó thì đúng độ khó trước, rồi độ khó lân cận.
 * Không loại hẳn câu đã làm: kho chỉ ~12 câu mà loại thì bài còn vài câu, không đủ để tính lượt.
 * Lấy trọn mục cho tới `limit` câu.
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
  const rank = (u: TargetedUnit) => {
    if (!order) return 0;
    const r = order.indexOf(u.difficulty ?? '');
    return r === -1 ? order.length : r; // không rõ độ khó → cuối cùng
  };
  // sort ổn định → giữ thứ tự ngẫu nhiên trong cùng hạng
  units.sort((a, b) => a.seenAt - b.seenAt || rank(a) - rank(b));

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
