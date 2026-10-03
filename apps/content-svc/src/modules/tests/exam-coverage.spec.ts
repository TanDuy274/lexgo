import { examCoverage, type CoverageUnit } from './exam-coverage';
import type { PartCode } from './test-blueprint';

const units = (
  part: PartCode,
  n: number,
  extra: Partial<CoverageUnit> = {},
): CoverageUnit[] =>
  Array.from({ length: n }, () => ({
    part,
    size: 1,
    documents: null,
    graphic: false,
    status: 'available' as const,
    ...extra,
  }));

/** Đủ đúng 1 Full test */
const oneFullTest = (): CoverageUnit[] => [
  ...units('P1', 6),
  ...units('P2', 25),
  ...units('P3', 10, { size: 3 }),
  ...units('P3', 3, { size: 3, graphic: true }),
  ...units('P4', 8, { size: 3 }),
  ...units('P4', 2, { size: 3, graphic: true }),
  ...units('P5', 30),
  ...units('P6', 4, { size: 4 }),
  ...units('P7', 10, { size: 3 }),
  ...units('P7', 2, { size: 5, documents: 2 }),
  ...units('P7', 3, { size: 5, documents: 3 }),
];

const part = (c: ReturnType<typeof examCoverage>, code: PartCode) =>
  c.parts.find((p) => p.code === code)!;

describe('examCoverage', () => {
  it('đủ đúng một đề thì ráp được 1 đề, thiếu đủ một khung cho đề thứ hai', () => {
    const c = examCoverage(oneFullTest());
    expect(c.fullTests).toBe(1);
    expect(part(c, 'P5').missingForNext).toBe(30);
    expect(part(c, 'P3').graphic?.missingForNext).toBe(3);
    expect(part(c, 'P7').p7?.single.missingForNext).toBe(10);
  });

  it('kho trống thì 0 đề và thiếu đúng khung Full test', () => {
    const c = examCoverage([]);
    expect(c.fullTests).toBe(0);
    expect(part(c, 'P2').missingForNext).toBe(25);
    expect(part(c, 'P6')).toMatchObject({ unit: 'group', perTest: 4 });
  });

  it('thiếu nhóm có hình thì P3 không ráp được dù đủ 13 nhóm', () => {
    const list = oneFullTest().filter((u) => !(u.part === 'P3' && u.graphic));
    list.push(...units('P3', 3, { size: 3 }));
    const c = examCoverage(list);
    expect(part(c, 'P3').fullTests).toBe(0);
    expect(c.fullTests).toBe(0);
    expect(part(c, 'P3').graphic?.missingForNext).toBe(3);
  });

  it('câu chờ duyệt không tính vào số đề ráp được', () => {
    const list = oneFullTest().filter((u) => u.part !== 'P1');
    list.push(...units('P1', 6, { status: 'pending' }));
    const c = examCoverage(list);
    expect(c.fullTests).toBe(0);
    expect(part(c, 'P1')).toMatchObject({
      available: 0,
      pending: 6,
      missingForNext: 6,
    });
  });

  it('bộ 5 câu chưa khai báo số văn bản lấp chỗ thiếu của bộ đôi / bộ ba', () => {
    const list = oneFullTest().filter(
      (u) => !(u.part === 'P7' && u.size === 5),
    );
    list.push(...units('P7', 5, { size: 5, documents: null }));
    const c = examCoverage(list);
    expect(part(c, 'P7').fullTests).toBe(1);
    expect(part(c, 'P7').p7?.unknownMulti).toBe(5);
  });
});
