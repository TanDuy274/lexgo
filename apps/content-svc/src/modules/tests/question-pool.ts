/**
 * Tách kho câu hỏi (`questions.pool`): câu dùng để ĐO (chẩn đoán, dự đoán điểm) và câu dùng để LUYỆN
 * không được lẫn nhau, để học viên không gặp trước câu của đề đo khi luyện.
 *
 * - Đề đo năng lực = Full test + Mini test `mixed` do admin soạn (trang Thi thử, `mode=exam`, analytics
 *   dùng để dự đoán điểm) → chỉ nhận câu `exam`.
 * - Đề luyện (luyện Part, Mini Nghe/Đọc, bài sinh riêng cho học viên) → chỉ nhận câu `practice`.
 * - Đổi kho (PATCH /questions/pool): `exam → practice` khi câu không còn trong đề đo chưa lưu trữ;
 *   `practice → exam` khi câu chưa từng nằm trong đề luyện (học viên có thể đã thấy).
 *
 * Số câu có sẵn trong kho luyện (analytics-svc gợi ý luyện) lấy qua GET /internal/questions/practice-pool-counts,
 * cùng điều kiện `practicePoolSql` với bài luyện sinh riêng (TestsService.generateTargeted).
 */

export type QuestionPool = 'exam' | 'practice';

const LISTENING_PARTS = ['P1', 'P2', 'P3', 'P4'];

/**
 * Mini test đang soạn có `skill` đổi theo câu đã thêm, nên ưu tiên khung đề (blueprint): khung có cả
 * Part nghe lẫn Part đọc → đề `mixed`. Đề đã publish thì `skill` đã khớp nội dung.
 */
export function isMeasurementTest(test: {
  type: string;
  skill?: string | null;
  isAiGenerated?: boolean;
  blueprint?: { parts?: Record<string, unknown> } | null;
}): boolean {
  if (test.isAiGenerated) return false;
  if (test.type === 'full_test') return true;
  if (test.type !== 'mini_test') return false;
  const parts = Object.keys(test.blueprint?.parts ?? {});
  if (parts.length > 0) {
    const listening = parts.some((c) => LISTENING_PARTS.includes(c));
    const reading = parts.some((c) => !LISTENING_PARTS.includes(c));
    return listening && reading;
  }
  return test.skill === 'mixed';
}

export function requiredPool(
  test: Parameters<typeof isMeasurementTest>[0],
): QuestionPool {
  return isMeasurementTest(test) ? 'exam' : 'practice';
}

/** Điều kiện SQL "đề `a` là đề đo năng lực" (khớp isMeasurementTest). */
export function measurementTestSql(a: string): string {
  return `(NOT ${a}.is_ai_generated AND (${a}.type = 'full_test' OR (${a}.type = 'mini_test' AND (
    CASE WHEN jsonb_typeof(${a}.blueprint->'parts') = 'object' AND ${a}.blueprint->'parts' <> '{}'::jsonb
      THEN (${a}.blueprint->'parts') ?| array['P1','P2','P3','P4']
       AND (${a}.blueprint->'parts') ?| array['P5','P6','P7']
      ELSE ${a}.skill = 'mixed' END))))`;
}

/** Kho mà đề `a` yêu cầu, dạng biểu thức SQL. */
export function requiredPoolSql(a: string): string {
  return `(CASE WHEN ${measurementTestSql(a)} THEN 'exam' ELSE 'practice' END)`;
}

/** Câu `qid` đang nằm trong một đề đo chưa lưu trữ (kể cả đề nháp đang soạn). */
export function inMeasurementSql(qid: string): string {
  return `EXISTS (SELECT 1 FROM content_svc.test_questions pm
    JOIN content_svc.tests pmt ON pmt.id = pm.test_id
    WHERE pm.question_id = ${qid} AND ${measurementTestSql('pmt')}
      AND pmt.status <> 'archived' AND pmt.deleted_at IS NULL)`;
}

/** Câu `qid` đã nằm trong một đề luyện chưa xóa (đề nháp đã xóa thì chưa ai thấy). */
export function inPracticeTestSql(qid: string): string {
  return `EXISTS (SELECT 1 FROM content_svc.test_questions pe
    JOIN content_svc.tests pet ON pet.id = pe.test_id
    WHERE pe.question_id = ${qid} AND NOT ${measurementTestSql('pet')}
      AND pet.deleted_at IS NULL)`;
}

/**
 * Kho luyện: câu `practice` đã duyệt, chưa xóa. Câu thuộc đoạn văn chỉ tính khi đoạn còn và cả nhóm đã duyệt,
 * để bài luyện có trọn nhóm câu như đề thật.
 */
export function practicePoolSql(q: string): string {
  return `(${q}.review_status = 'approved' AND ${q}.deleted_at IS NULL AND ${q}.pool = 'practice'
    AND (${q}.passage_id IS NULL OR (
      EXISTS (SELECT 1 FROM content_svc.passages pp WHERE pp.id = ${q}.passage_id AND pp.deleted_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM content_svc.questions po
        WHERE po.passage_id = ${q}.passage_id AND po.deleted_at IS NULL
          AND po.review_status <> 'approved'))))`;
}

export const POOL_LABELS: Record<QuestionPool, string> = {
  exam: 'kho đề thi',
  practice: 'kho luyện tập',
};

export function poolConflictMessage(pool: QuestionPool, n: number): string {
  return pool === 'exam'
    ? `${n} câu thuộc ${POOL_LABELS.practice}. Đề đo năng lực (Full test / Mini test tổng hợp) chỉ dùng câu thuộc ${POOL_LABELS.exam}.`
    : `${n} câu thuộc ${POOL_LABELS.exam}. Đề luyện chỉ dùng câu thuộc ${POOL_LABELS.practice}, để học viên không gặp trước câu của đề đo.`;
}
