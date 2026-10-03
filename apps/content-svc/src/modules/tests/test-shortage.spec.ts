import { splitSingles, testShortage } from './test-shortage';
import type { BuilderItem, PartProgress } from './test-blueprint';

const item = (size: number, extra: Partial<BuilderItem> = {}): BuilderItem => ({
  kind: size > 1 ? 'group' : 'question',
  id: Math.random().toString(),
  code: null,
  source: 'ai',
  questionIds: [],
  size,
  documents: null,
  speakerCount: null,
  label: null,
  formats: [],
  status: 'approved',
  missingAudio: false,
  ...extra,
});

const part = (
  code: PartProgress['code'],
  target: PartProgress['target'],
  items: BuilderItem[],
): PartProgress => ({
  code,
  unit: target.groups != null ? 'group' : 'question',
  target,
  current: {
    questions: items.reduce((s, x) => s + x.size, 0),
    groups: items.filter((x) => x.kind === 'group').length,
  },
  items,
});

describe('splitSingles', () => {
  it('chia đều câu cho các bài đơn 2–4 câu', () => {
    expect(splitSingles(10, 29)).toEqual([
      [3, 9],
      [2, 1],
    ]);
    expect(splitSingles(3, 12)).toEqual([[4, 3]]);
    expect(splitSingles(0, 5)).toEqual([]);
  });
});

describe('testShortage', () => {
  it('Full test trống: P3 tách nhóm có hình, P7 tách bài đơn / đôi / ba', () => {
    const lots = testShortage({ type: 'full_test' }, [
      part('P1', { questions: 6 }, []),
      part('P3', { questions: 39, groups: 13 }, []),
      part('P7', { questions: 54, groups: 15 }, []),
    ]);
    expect(lots).toEqual([
      { part: 'P1', units: 6 },
      { part: 'P3', units: 3, graphic: true },
      { part: 'P3', units: 10 },
      { part: 'P7', units: 9, p7Format: 'single', questionsPerGroup: 3 },
      { part: 'P7', units: 1, p7Format: 'single', questionsPerGroup: 2 },
      { part: 'P7', units: 2, p7Format: 'double' },
      { part: 'P7', units: 3, p7Format: 'triple' },
    ]);
  });

  it('đã có đủ nhóm có hình thì chỉ sinh nhóm thường', () => {
    const lots = testShortage({ type: 'full_test' }, [
      part('P4', { questions: 30, groups: 10 }, [
        item(3, { formats: ['graphic'] }),
        item(3, { formats: ['graphic'] }),
        item(3),
      ]),
    ]);
    expect(lots).toEqual([{ part: 'P4', units: 7 }]);
  });

  it('Mini test không bắt nhóm có hình, Part đủ thì bỏ qua', () => {
    const lots = testShortage({ type: 'mini_test' }, [
      part('P3', { questions: 6, groups: 2 }, []),
      part('P5', { questions: 2 }, [item(1), item(1)]),
    ]);
    expect(lots).toEqual([{ part: 'P3', units: 2 }]);
  });
});
