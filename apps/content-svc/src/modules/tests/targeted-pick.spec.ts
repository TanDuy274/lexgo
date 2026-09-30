import { pickTargeted, toUnits, type TargetedCandidate } from './targeted-pick';
import { isMeasurementTest, requiredPool } from './question-pool';

const single = (id: string, difficulty = 'medium'): TargetedCandidate => ({
  id,
  passageId: null,
  groupOrder: null,
  difficulty,
});
const group = (
  passageId: string,
  n: number,
  difficulty = 'medium',
): TargetedCandidate[] =>
  // Cố ý đảo thứ tự để kiểm tra việc xếp theo group_order
  Array.from({ length: n }, (_, i) => ({
    id: `${passageId}-${n - i}`,
    passageId,
    groupOrder: n - i,
    difficulty,
  }));

// random cố định → thứ tự xáo trộn tất định
const noShuffle = () => 0.999;

describe('toUnits', () => {
  it('gom câu cùng passage thành 1 mục, xếp theo group_order', () => {
    const units = toUnits([single('a'), ...group('p1', 3)]);
    expect(units).toHaveLength(2);
    expect(units.find((u) => u.key === 'p1')?.questionIds).toEqual([
      'p1-1',
      'p1-2',
      'p1-3',
    ]);
  });
});

describe('pickTargeted', () => {
  it('không tách nhóm câu và không vượt limit', () => {
    const cands = [
      ...group('p1', 3),
      ...group('p2', 3),
      ...group('p3', 3),
      ...group('p4', 3),
    ];
    const picked = pickTargeted(cands, 10, undefined, noShuffle);
    expect(picked).toHaveLength(9);
    for (const p of ['p1', 'p2', 'p3', 'p4']) {
      const n = picked.filter((id) => id.startsWith(`${p}-`)).length;
      expect([0, 3]).toContain(n);
    }
  });

  it('bỏ nhóm không vừa để lấy mục nhỏ hơn còn vừa', () => {
    const cands = [
      ...group('p1', 4),
      ...group('p2', 4),
      single('a'),
      single('b'),
    ];
    const picked = pickTargeted(cands, 10, undefined, noShuffle);
    expect(picked).toHaveLength(10);
  });

  it('mọi nhóm lớn hơn limit thì vẫn lấy 1 nhóm', () => {
    const picked = pickTargeted(group('p1', 5), 3, undefined, noShuffle);
    expect(picked).toHaveLength(5);
  });

  it('ưu tiên đúng độ khó, thiếu thì bù độ khó lân cận', () => {
    const cands = [
      single('h1', 'hard'),
      single('e1', 'easy'),
      single('m1', 'medium'),
      single('m2', 'medium'),
      single('x1', 'unknown'),
    ];
    expect(pickTargeted(cands, 3, 'medium', noShuffle).sort()).toEqual([
      'e1',
      'm1',
      'm2',
    ]);
    expect(pickTargeted(cands, 2, 'hard', noShuffle)).toEqual(['h1', 'm1']);
  });

  it('ưu tiên câu chưa làm, rồi câu làm lâu nhất, trước cả độ khó', () => {
    const seen = (id: string, seenAt: number, difficulty = 'easy') => ({
      ...single(id, difficulty),
      seenAt,
    });
    const cands = [
      seen('e-new', 200),
      seen('e-old', 100),
      single('h-unseen', 'hard'),
      single('e-unseen', 'easy'),
    ];
    expect(pickTargeted(cands, 3, 'easy', noShuffle)).toEqual([
      'e-unseen',
      'h-unseen',
      'e-old',
    ]);
  });

  it('nhóm câu tính là đã làm nếu có một câu đã làm', () => {
    const p1 = group('p1', 2).map((c, i) => ({ ...c, seenAt: i ? 100 : null }));
    const picked = pickTargeted(
      [...p1, ...group('p2', 2)],
      2,
      undefined,
      noShuffle,
    );
    expect(picked).toEqual(['p2-1', 'p2-2']);
  });

  it('không có ứng viên → rỗng', () => {
    expect(pickTargeted([], 10)).toEqual([]);
  });
});

describe('isMeasurementTest', () => {
  it('Full test và Mini mixed do admin soạn là đề đo', () => {
    expect(isMeasurementTest({ type: 'full_test' })).toBe(true);
    expect(isMeasurementTest({ type: 'mini_test', skill: 'mixed' })).toBe(true);
  });

  it('đề luyện Part, Mini Nghe/Đọc, đề AI sinh riêng là đề luyện', () => {
    expect(isMeasurementTest({ type: 'part_practice', skill: 'reading' })).toBe(
      false,
    );
    expect(isMeasurementTest({ type: 'mini_test', skill: 'listening' })).toBe(
      false,
    );
    expect(
      isMeasurementTest({
        type: 'mini_test',
        skill: 'mixed',
        isAiGenerated: true,
      }),
    ).toBe(false);
  });

  it('Mini test đang soạn: phân loại theo khung đề, không theo câu đã thêm', () => {
    const blueprint = { parts: { P2: {}, P5: {} } };
    expect(
      isMeasurementTest({ type: 'mini_test', skill: 'reading', blueprint }),
    ).toBe(true);
    expect(
      isMeasurementTest({
        type: 'mini_test',
        skill: 'mixed',
        blueprint: { parts: { P5: {}, P7: {} } },
      }),
    ).toBe(false);
  });
});

describe('requiredPool', () => {
  it('đề đo nhận câu kho đề thi, đề luyện nhận câu kho luyện tập', () => {
    expect(requiredPool({ type: 'full_test' })).toBe('exam');
    expect(requiredPool({ type: 'mini_test', skill: 'mixed' })).toBe('exam');
    expect(requiredPool({ type: 'part_practice', skill: 'reading' })).toBe(
      'practice',
    );
    expect(requiredPool({ type: 'part_practice', isAiGenerated: true })).toBe(
      'practice',
    );
  });
});
