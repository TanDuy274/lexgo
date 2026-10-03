/**
 * Độ phủ kho đề theo khung Full test (docs/phan_tich_sinh_bang_ai.md §7): kho đề còn ráp được bao nhiêu đề đo
 * KHÔNG trùng câu với đề đo đã có, và thiếu gì để ráp thêm một đề. Hàm thuần: nhận các đơn vị (câu lẻ / nhóm câu)
 * đã đếm từ DB, trả bảng theo Part.
 *
 * - Sẵn sàng (`available`): đã duyệt, thuộc kho đề, chưa nằm trong đề đo nào chưa lưu trữ — đúng ứng viên của Tự lấp.
 * - Chờ duyệt (`pending`): câu / nhóm kho đề đang chờ duyệt (sẽ thành sẵn sàng nếu được duyệt).
 * - Ràng buộc kèm theo: P3 có 3 nhóm có hình mỗi đề, P4 có 2; P7 có 10 bài đơn, 2 bộ đôi, 3 bộ ba
 *   (docs/chuan_de_toeic_lr.md §2).
 */
import { FULL_TEST, PART_CODES, type PartCode } from './test-blueprint';

export type CoverageUnit = {
  part: PartCode;
  /** Số câu của đơn vị (câu lẻ = 1) */
  size: number;
  /** Số văn bản (P7; null = chưa khai báo, dữ liệu mẫu) */
  documents: number | null;
  graphic: boolean;
  status: 'available' | 'pending';
};

export type CoverageCount = {
  /** Số đơn vị một Full test cần */
  perTest: number;
  available: number;
  pending: number;
  /** Còn thiếu bao nhiêu đơn vị đã duyệt để ráp thêm một đề (so với mốc chung của cả đề) */
  missingForNext: number;
};

export type PartCoverage = CoverageCount & {
  code: PartCode;
  unit: 'question' | 'group';
  /** Số Full test ráp được nếu chỉ xét Part này */
  fullTests: number;
  graphic?: CoverageCount;
  p7?: {
    single: CoverageCount;
    double: CoverageCount;
    triple: CoverageCount;
    unknownMulti: number;
  };
};

export type ExamCoverage = { fullTests: number; parts: PartCoverage[] };

const GRAPHIC_PER_TEST: Partial<Record<PartCode, number>> = { P3: 3, P4: 2 };
const P7_PER_TEST = { single: 10, double: 2, triple: 3 };

const ready = (units: CoverageUnit[]) =>
  units.filter((u) => u.status === 'available').length;

function count(
  units: CoverageUnit[],
  perTest: number,
  next: number,
): CoverageCount {
  const available = ready(units);
  return {
    perTest,
    available,
    pending: units.length - available,
    missingForNext: Math.max(0, perTest * next - available),
  };
}

function p7Split(units: CoverageUnit[]) {
  return {
    single: units.filter((u) => u.size < 5),
    double: units.filter((u) => u.size === 5 && u.documents === 2),
    triple: units.filter((u) => u.size === 5 && u.documents === 3),
    unknown: units.filter(
      (u) => u.size === 5 && u.documents !== 2 && u.documents !== 3,
    ),
  };
}

/** Số đề ráp được nếu chỉ xét Part này. P7: bộ 5 câu chưa khai báo số văn bản lấp được cả chỗ đôi lẫn ba (như Tự lấp). */
function testsFromPart(code: PartCode, units: CoverageUnit[]): number {
  const target = FULL_TEST[code];
  const perTest = target.groups ?? target.questions ?? 1;
  let n = Math.floor(ready(units) / perTest);
  const graphicPer = GRAPHIC_PER_TEST[code];
  if (graphicPer)
    n = Math.min(
      n,
      Math.floor(ready(units.filter((u) => u.graphic)) / graphicPer),
    );
  if (code === 'P7') {
    const s = p7Split(units);
    const [single, double, triple, unknown] = [
      s.single,
      s.double,
      s.triple,
      s.unknown,
    ].map(ready);
    n = 0;
    while (
      single >= P7_PER_TEST.single * (n + 1) &&
      Math.max(0, P7_PER_TEST.double * (n + 1) - double) +
        Math.max(0, P7_PER_TEST.triple * (n + 1) - triple) <=
        unknown
    )
      n++;
  }
  return n;
}

export function examCoverage(units: CoverageUnit[]): ExamCoverage {
  const byPart = new Map(
    PART_CODES.map((code) => [code, units.filter((u) => u.part === code)]),
  );
  const perPart = PART_CODES.map((code) =>
    testsFromPart(code, byPart.get(code)!),
  );
  const fullTests = Math.min(...perPart);
  const next = fullTests + 1;

  const parts = PART_CODES.map((code, i): PartCoverage => {
    const own = byPart.get(code)!;
    const target = FULL_TEST[code];
    const out: PartCoverage = {
      code,
      unit: target.groups != null ? 'group' : 'question',
      fullTests: perPart[i],
      ...count(own, target.groups ?? target.questions ?? 0, next),
    };
    const graphicPer = GRAPHIC_PER_TEST[code];
    if (graphicPer)
      out.graphic = count(
        own.filter((u) => u.graphic),
        graphicPer,
        next,
      );
    if (code === 'P7') {
      const s = p7Split(own);
      const unknownMulti = ready(s.unknown);
      const double = count(s.double, P7_PER_TEST.double, next);
      const triple = count(s.triple, P7_PER_TEST.triple, next);
      // Bộ chưa khai báo số văn bản lấp chỗ thiếu của bộ đôi trước, rồi bộ ba
      const fillDouble = Math.min(unknownMulti, double.missingForNext);
      const fillTriple = Math.min(
        unknownMulti - fillDouble,
        triple.missingForNext,
      );
      out.p7 = {
        single: count(s.single, P7_PER_TEST.single, next),
        double: {
          ...double,
          missingForNext: double.missingForNext - fillDouble,
        },
        triple: {
          ...triple,
          missingForNext: triple.missingForNext - fillTriple,
        },
        unknownMulti,
      };
    }
    return out;
  });
  return { fullTests, parts };
}
