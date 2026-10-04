/**
 * Quy đổi điểm 5–495 / kỹ năng, dùng chung cho UscoringService và script chấm lại
 * (src/database/scripts/rescore-attempts.ts).
 *
 * Bảng quy đổi (score_conversion_tables) và công thức dự phòng đều tính trên thang 100 câu / kỹ năng
 * như Full test. Mini test hay làm theo phần có ít câu hơn → quy số câu đúng về thang 100 trước
 * (vd. Mini 23/31 câu nghe ≈ 74/100), nếu không thì 23 câu đúng bị đổi như 23/100 câu.
 */
import type { DataSource, EntityManager } from 'typeorm';

export type Skill = 'listening' | 'reading';
export const SKILLS: Skill[] = ['listening', 'reading'];

export type ScaledScores = {
  listeningScaled: number | null;
  readingScaled: number | null;
  /** Chỉ có khi bài có cả Nghe lẫn Đọc */
  totalScaled: number | null;
};

/**
 * Câu thuộc Part này có nằm trong phạm vi bài làm không. scope do web-client gửi:
 * full | all | targeted (cả đề), listening | reading, parts-part5_part6.
 */
export function inScope(
  scope: string | null | undefined,
  skill: string,
  part?: number,
): boolean {
  if (!scope || scope === 'full' || scope === 'all' || scope === 'targeted')
    return true;
  if (scope === 'listening' || scope === 'reading') return skill === scope;
  if (scope.startsWith('parts-'))
    return part != null && scope.slice(6).split('_').includes(`part${part}`);
  return true;
}

/**
 * Số câu của đề theo kỹ năng, chỉ tính các Part trong phạm vi bài làm (câu bỏ trống vẫn là câu
 * của bài, client chỉ gửi câu đã chọn). `partCounts` từ content-svc POST /internal/grading.
 */
export function questionsInScope(
  partCounts: { part: number; skill: string; n: number }[],
  scope: string | null | undefined,
): Record<Skill, number> {
  const total: Record<Skill, number> = { listening: 0, reading: 0 };
  for (const r of partCounts) {
    if (
      (r.skill === 'listening' || r.skill === 'reading') &&
      inScope(scope, r.skill, r.part)
    )
      total[r.skill] += r.n;
  }
  return total;
}

/** Bảng quy đổi của một exam_id: skill → (raw/100 → điểm). Rỗng thì dùng công thức dự phòng. */
export type ConversionTable = Map<Skill, Map<number, number>>;

export async function loadConversionTable(
  db: DataSource | EntityManager,
  examId: number | null | undefined,
): Promise<ConversionTable> {
  const table: ConversionTable = new Map();
  if (!examId) return table;
  const rows: {
    skill: Skill;
    raw_score_min: number;
    raw_score_max: number;
    scaled_score: number;
  }[] = await db.query(
    `SELECT skill, raw_score_min, raw_score_max, scaled_score
       FROM practice_svc.score_conversion_tables WHERE exam_id = $1`,
    [examId],
  );
  for (const r of rows) {
    const bySkill = table.get(r.skill) ?? new Map<number, number>();
    for (let raw = r.raw_score_min; raw <= r.raw_score_max; raw++)
      bySkill.set(raw, Number(r.scaled_score));
    table.set(r.skill, bySkill);
  }
  return table;
}

/** Dự phòng khi chưa seed bảng: tuyến tính 100 câu → 495, làm tròn bội số 5 */
function fallbackScaled(raw100: number) {
  if (raw100 <= 0) return 5;
  return Math.min(495, Math.round((raw100 * 4.95) / 5) * 5);
}

export function computeScaledScores(
  correct: Record<Skill, number>,
  total: Record<Skill, number>,
  table: ConversionTable,
): ScaledScores {
  const scaled = (skill: Skill): number | null => {
    // Đề lệch dữ liệu (câu đã trả lời không còn trong đề): lấy ít nhất bằng số câu đúng
    const n = Math.max(total[skill], correct[skill]);
    if (n === 0) return null;
    const raw100 = Math.min(100, Math.round((correct[skill] * 100) / n));
    return table.get(skill)?.get(raw100) ?? fallbackScaled(raw100);
  };
  const listeningScaled = scaled('listening');
  const readingScaled = scaled('reading');
  return {
    listeningScaled,
    readingScaled,
    totalScaled:
      listeningScaled != null && readingScaled != null
        ? listeningScaled + readingScaled
        : null,
  };
}
