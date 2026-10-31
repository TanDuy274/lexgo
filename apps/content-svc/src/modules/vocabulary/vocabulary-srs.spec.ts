/**
 * F15 – Ôn từ vựng theo lịch ôn ngắt quãng (SRS). Mỗi `it` là một ca UTCID trong scripts/testing/specs/F15.json
 * (sheet F15_OnTuVungSRS của docs/testing/Lexgo_TestCase.xlsx); sửa ca ở một bên thì sửa cả hai.
 *
 * Gọi thẳng VocabularyService.evaluateVocabulary() thật, đi qua scheduleNext() thật (srs.ts); chỉ giả repo từ vựng
 * và repo tiến độ. Đồng hồ cố định ở NOW. Các hàm thuần của srs.ts (masteryOf, intervalLabel, previewLabels) kiểm
 * trực tiếp; srs.spec.ts (có sẵn) kiểm cùng ý ở vài ca, xem `same_as` trong spec.
 */
import { NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import type { SrsQuality, StudyMode } from './dto/evaluate-vocabulary.dto';
import type { UserVocabularyProgress } from './entities/user-vocabulary-progress.entity';
import type { Vocabulary } from './entities/vocabulary.entity';
import type { VocabularySet } from './entities/vocabulary-set.entity';
import type { VocabTopic } from '../taxonomy/entities/vocab-topic.entity';
import { intervalLabel, masteryOf, previewLabels, scheduleNext } from './srs';
import { VocabularyService } from './vocabulary.service';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const WORD = '33333333-3333-4333-8333-333333333333';

const NOW = new Date('2026-10-31T03:00:00.000Z');
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const after = (ms: number) => new Date(NOW.getTime() + ms);

/** Từ chung đã duyệt */
const word = (over: Partial<Vocabulary> = {}): Vocabulary =>
  ({
    id: WORD,
    word: 'invoice',
    ownerId: null,
    reviewStatus: 'approved',
    ...over,
  }) as Vocabulary;

/** Tiến độ đã có: khoảng ôn `intervalDays`, hệ số dễ `easeFactor`, mặc định đến hạn từ 1 giờ trước */
const progress = (
  intervalDays: number,
  easeFactor: number,
  over: Partial<UserVocabularyProgress> = {},
): UserVocabularyProgress => ({
  id: 'p1',
  userId: USER,
  vocabulary: word(),
  masteryLevel: 'reviewing',
  correctCount: 3,
  wrongCount: 1,
  nextReviewAt: after(-60 * MIN),
  lastReviewedAt: after(-intervalDays * DAY),
  easeFactor,
  intervalDays,
  ...over,
});

function world(
  vocab: Vocabulary | null = word(),
  existing: UserVocabularyProgress | null = null,
) {
  const vocabRepo = {
    findOne: jest.fn(({ where }: { where: { id: string } }) =>
      Promise.resolve(vocab && vocab.id === where.id ? vocab : null),
    ),
  };
  const progressRepo = {
    findOne: jest.fn(() => Promise.resolve(existing)),
    create: jest.fn(
      (x: Partial<UserVocabularyProgress>) =>
        ({ ...x }) as UserVocabularyProgress,
    ),
    save: jest.fn((p: UserVocabularyProgress) => Promise.resolve(p)),
  };
  const service = new VocabularyService(
    vocabRepo as unknown as Repository<Vocabulary>,
    {} as Repository<VocabularySet>,
    {} as Repository<VocabTopic>,
    progressRepo as unknown as Repository<UserVocabularyProgress>,
  );
  const evaluate = (quality: SrsQuality, mode?: StudyMode, id = WORD) =>
    service.evaluateVocabulary(USER, id, quality, mode);
  return { service, vocabRepo, progressRepo, evaluate };
}

async function rejection(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error('Mong đợi lỗi nhưng hàm chạy xong');
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('F15 – Ôn từ vựng theo lịch SRS', () => {
  describe('evaluateVocabulary(): thẻ mới', () => {
    it('UTCID01: chấm Tốt → tạo tiến độ, ôn lại sau 2 ngày, đang học', async () => {
      const w = world();
      const p = await w.evaluate('good', 'flashcard');

      expect(w.progressRepo.create).toHaveBeenCalledTimes(1);
      expect(p).toMatchObject({
        userId: USER,
        intervalDays: 2,
        easeFactor: 2.5,
        nextReviewAt: after(2 * DAY),
        masteryLevel: 'learning',
        correctCount: 1,
        wrongCount: 0,
        lastReviewedAt: NOW,
      });
      expect(p.vocabulary.id).toBe(WORD);
      expect(w.progressRepo.save).toHaveBeenCalledWith(p);
    });

    it('UTCID02: chấm Quên → học lại sau 10 phút, thẻ mới không bị trừ hệ số dễ', async () => {
      const w = world();
      const p = await w.evaluate('again', 'flashcard');
      expect(p).toMatchObject({
        intervalDays: 0,
        easeFactor: 2.5,
        nextReviewAt: after(10 * MIN),
        masteryLevel: 'learning',
        correctCount: 0,
        wrongCount: 1,
      });
    });

    it('UTCID03: chấm Khó, không gửi mode (mặc định flashcard) → 1 ngày, hệ số dễ 2.35', async () => {
      const w = world();
      const p = await w.evaluate('hard');
      expect(p).toMatchObject({ intervalDays: 1, nextReviewAt: after(DAY) });
      expect(p.easeFactor).toBeCloseTo(2.35);
    });

    it('UTCID04: chấm Dễ → 4 ngày, hệ số dễ 2.65', async () => {
      const w = world();
      const p = await w.evaluate('easy', 'flashcard');
      expect(p).toMatchObject({
        intervalDays: 4,
        nextReviewAt: after(4 * DAY),
      });
      expect(p.easeFactor).toBeCloseTo(2.65);
    });

    it('UTCID05: "Tôi đã biết từ này" → ôn lại sau 14 ngày, đang ôn, hệ số dễ giữ nguyên', async () => {
      const w = world();
      const p = await w.evaluate('known', 'flashcard');
      expect(p).toMatchObject({
        intervalDays: 14,
        easeFactor: 2.5,
        nextReviewAt: after(14 * DAY),
        masteryLevel: 'reviewing',
        correctCount: 1,
      });
    });
  });

  describe('evaluateVocabulary(): thẻ đã có tiến độ (flashcard)', () => {
    it('UTCID06: "Tôi đã biết" ở từ đã có tiến độ → tính như Dễ, không kéo lịch xuống 14 ngày', async () => {
      const w = world(word(), progress(30, 2.5));
      const p = await w.evaluate('known', 'flashcard');
      expect(p).toMatchObject({
        intervalDays: 98, // max(Tốt 75 + 1, round(30 × 2.5 × 1.3))
        nextReviewAt: after(98 * DAY),
        masteryLevel: 'mastered',
      });
      expect(p.easeFactor).toBeCloseTo(2.65);
      expect(w.progressRepo.create).not.toHaveBeenCalled();
    });

    it('UTCID07: đến hạn, chấm Tốt → khoảng × hệ số dễ (25 ngày), đã thuộc, cộng lượt đúng', async () => {
      const w = world(word(), progress(10, 2.5));
      const p = await w.evaluate('good', 'flashcard');
      expect(p).toMatchObject({
        id: 'p1',
        intervalDays: 25,
        easeFactor: 2.5,
        nextReviewAt: after(25 * DAY),
        masteryLevel: 'mastered',
        correctCount: 4,
        wrongCount: 1,
        lastReviewedAt: NOW,
      });
    });

    it('UTCID08: đến hạn, chấm Khó → khoảng × 1.2 (12 ngày), đang ôn, hệ số dễ 2.35', async () => {
      const w = world(word(), progress(10, 2.5));
      const p = await w.evaluate('hard', 'flashcard');
      expect(p).toMatchObject({ intervalDays: 12, masteryLevel: 'reviewing' });
      expect(p.easeFactor).toBeCloseTo(2.35);
    });

    it('UTCID09: từ đã thuộc (30 ngày) chấm Quên → khoảng ôn về 0, học lại sau 10 phút, hệ số dễ 2.3', async () => {
      const w = world(word(), progress(30, 2.5, { masteryLevel: 'mastered' }));
      const p = await w.evaluate('again', 'flashcard');
      expect(p).toMatchObject({
        intervalDays: 0,
        nextReviewAt: after(10 * MIN),
        masteryLevel: 'learning',
        correctCount: 3,
        wrongCount: 2,
      });
      expect(p.easeFactor).toBeCloseTo(2.3);
    });

    it('UTCID10: hệ số dễ ở mức thấp nhất 1.3, chấm Quên → giữ 1.3', async () => {
      const w = world(word(), progress(10, 1.3));
      const p = await w.evaluate('again', 'flashcard');
      expect(p.easeFactor).toBe(1.3);
    });

    it('UTCID11: hệ số dễ ở mức cao nhất 3.0, chấm Dễ → giữ 3.0, khoảng 39 ngày', async () => {
      const w = world(word(), progress(10, 3));
      const p = await w.evaluate('easy', 'flashcard');
      expect(p).toMatchObject({ easeFactor: 3, intervalDays: 39 }); // round(10 × 3 × 1.3)
    });

    it('UTCID12: vừa Quên (khoảng 0, hệ số 2.3), chấm Tốt → học lại như thẻ mới: 2 ngày, giữ hệ số 2.3', async () => {
      const w = world(word(), progress(0, 2.3, { nextReviewAt: after(-MIN) }));
      const p = await w.evaluate('good', 'flashcard');
      expect(p).toMatchObject({
        intervalDays: 2,
        nextReviewAt: after(2 * DAY),
      });
      expect(p.easeFactor).toBeCloseTo(2.3);
    });

    it('UTCID13: flashcard chấm Tốt từ chưa đến hạn → vẫn xếp lịch mới (người học tự chấm)', async () => {
      const w = world(
        word(),
        progress(10, 2.5, { nextReviewAt: after(5 * DAY) }),
      );
      const p = await w.evaluate('good', 'flashcard');
      expect(p).toMatchObject({
        intervalDays: 25,
        nextReviewAt: after(25 * DAY),
      });
    });
  });

  describe('evaluateVocabulary(): trắc nghiệm / gõ từ', () => {
    it('UTCID14: trắc nghiệm đúng, từ đến hạn → tính như Tốt (25 ngày)', async () => {
      const w = world(word(), progress(10, 2.5));
      const p = await w.evaluate('good', 'quiz');
      expect(p).toMatchObject({ intervalDays: 25, correctCount: 4 });
    });

    it('UTCID15: trắc nghiệm đúng, từ chưa đến hạn → chỉ cộng lượt đúng, giữ lịch ôn', async () => {
      const due = after(5 * DAY);
      const w = world(word(), progress(10, 2.5, { nextReviewAt: due }));
      const p = await w.evaluate('good', 'quiz');
      expect(p).toMatchObject({
        intervalDays: 10,
        easeFactor: 2.5,
        nextReviewAt: due,
        masteryLevel: 'reviewing',
        correctCount: 4,
        lastReviewedAt: NOW,
      });
      expect(w.progressRepo.save).toHaveBeenCalledTimes(1);
    });

    it('UTCID16: trắc nghiệm sai, từ chưa đến hạn → vẫn tính Quên: học lại sau 10 phút', async () => {
      const w = world(
        word(),
        progress(10, 2.5, { nextReviewAt: after(5 * DAY) }),
      );
      const p = await w.evaluate('again', 'quiz');
      expect(p).toMatchObject({
        intervalDays: 0,
        nextReviewAt: after(10 * MIN),
        wrongCount: 2,
      });
      expect(p.easeFactor).toBeCloseTo(2.3);
    });

    it('UTCID17: gõ từ đúng (gửi easy) ở thẻ mới → hệ thống chấm Tốt: 2 ngày, không phải 4', async () => {
      const w = world();
      const p = await w.evaluate('easy', 'typing');
      expect(p).toMatchObject({ intervalDays: 2, easeFactor: 2.5 });
    });
  });

  describe('evaluateVocabulary(): quyền xem từ', () => {
    it('UTCID18: từ không tồn tại hoặc đã xóa → 404, không ghi tiến độ', async () => {
      const w = world(null);
      const e = await rejection(w.evaluate('good', 'flashcard'));
      expect(e).toBeInstanceOf(NotFoundException);
      expect((e as Error).message).toBe(`Không tìm thấy từ vựng ${WORD}`);
      expect(w.progressRepo.findOne).not.toHaveBeenCalled();
      expect(w.progressRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID19: từ chung đang chờ duyệt → 404', async () => {
      const w = world(word({ reviewStatus: 'pending' }));
      const e = await rejection(w.evaluate('good', 'flashcard'));
      expect(e).toBeInstanceOf(NotFoundException);
      expect(w.progressRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID20: từ cá nhân của học viên khác → 404', async () => {
      const w = world(word({ ownerId: OTHER }));
      const e = await rejection(w.evaluate('good', 'flashcard'));
      expect(e).toBeInstanceOf(NotFoundException);
      expect(w.progressRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID21: từ cá nhân của chính học viên (chưa duyệt) → chấm được', async () => {
      const w = world(word({ ownerId: USER, reviewStatus: 'pending' }));
      const p = await w.evaluate('good', 'flashcard');
      expect(p).toMatchObject({ intervalDays: 2, correctCount: 1 });
      expect(w.progressRepo.save).toHaveBeenCalledTimes(1);
    });
  });

  describe('srs.ts: lịch ôn và nhãn', () => {
    it('UTCID22: mức thuộc theo khoảng ôn ở biên 6 / 7 / 20 / 21 ngày', () => {
      expect([6, 7, 20, 21].map(masteryOf)).toEqual([
        'learning',
        'reviewing',
        'reviewing',
        'mastered',
      ]);
    });

    it('UTCID23: Khó luôn dài thêm ít nhất 1 ngày (khoảng 1 ngày, 1 × 1.2 làm tròn = 1)', () => {
      const r = scheduleNext({ intervalDays: 1, easeFactor: 2.5 }, 'hard', NOW);
      expect(r.intervalDays).toBe(2);
    });

    it('UTCID24: Dễ luôn dài hơn Tốt (khoảng 1 ngày, hệ số dễ 1.3)', () => {
      const state = { intervalDays: 1, easeFactor: 1.3 };
      expect(scheduleNext(state, 'good', NOW).intervalDays).toBe(2);
      expect(scheduleNext(state, 'easy', NOW).intervalDays).toBe(3);
    });

    it('UTCID25: thẻ "đã biết" ôn đúng lần kế → khoảng ôn giãn tiếp, lên đã thuộc', () => {
      const first = scheduleNext(null, 'known', NOW);
      const second = scheduleNext(first, 'good', first.nextReviewAt);
      expect([first.intervalDays, first.masteryLevel]).toEqual([
        14,
        'reviewing',
      ]);
      expect([second.intervalDays, second.masteryLevel]).toEqual([
        35,
        'mastered',
      ]);
    });

    const label = (intervalDays: number) =>
      intervalLabel({
        intervalDays,
        easeFactor: 2.5,
        nextReviewAt: NOW,
        masteryLevel: masteryOf(intervalDays),
      });

    it('UTCID26: nhãn khoảng ôn 0 / 29 / 30 ngày → "10 phút" / "29 ngày" / "1 tháng"', () => {
      expect([0, 29, 30].map(label)).toEqual(['10 phút', '29 ngày', '1 tháng']);
    });

    it('UTCID27: nhãn khoảng ôn 364 / 365 / 500 ngày → "12 tháng" / "1 năm" / "1.4 năm"', () => {
      expect([364, 365, 500].map(label)).toEqual([
        '12 tháng',
        '1 năm',
        '1.4 năm',
      ]);
    });

    it('UTCID28: nhãn xem trước của thẻ mới', () => {
      expect(previewLabels(null)).toEqual({
        again: '10 phút',
        hard: '1 ngày',
        good: '2 ngày',
        easy: '4 ngày',
        known: '14 ngày',
      });
    });

    it('UTCID29: nhãn xem trước của thẻ 10 ngày, hệ số 2.5 (known = Dễ)', () => {
      expect(previewLabels({ intervalDays: 10, easeFactor: 2.5 })).toEqual({
        again: '10 phút',
        hard: '12 ngày',
        good: '25 ngày',
        easy: '1 tháng',
        known: '1 tháng',
      });
    });
  });
});
