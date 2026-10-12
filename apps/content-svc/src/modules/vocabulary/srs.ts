import type { SrsQuality } from './dto/evaluate-vocabulary.dto';

/**
 * Lịch ôn lặp lại ngắt quãng (SM-2 rút gọn, gần cách Anki chấm 4 mức).
 *
 * - Quên (again): học lại sau 10 phút, khoảng ôn về 0, hệ số dễ −0,2.
 * - Khó (hard):   khoảng × 1,2 (ít nhất +1 ngày), hệ số dễ −0,15.
 * - Tốt (good):   khoảng × hệ số dễ (ít nhất +1 ngày).
 * - Dễ (easy):    khoảng × hệ số dễ × 1,3 (luôn dài hơn Tốt), hệ số dễ +0,15.
 * Thẻ mới: Khó 1 ngày, Tốt 2 ngày, Dễ 4 ngày. Hệ số dễ trong [1,3; 3].
 * - Đã biết (known): 'Tôi đã biết từ này' ở thẻ mới → ôn lại sau 14 ngày (vẫn là 'đang ôn', chưa phải 'đã thuộc'; ôn
 *   đúng lần đó thì khoảng ôn giãn tiếp), hệ số dễ giữ nguyên. Thẻ đã có lịch ôn thì known = easy.
 *
 * Mức thuộc theo khoảng ôn: ≥ 21 ngày = đã thuộc, ≥ 7 ngày = đang ôn, còn lại = đang học.
 */

export const RELEARN_MINUTES = 10;
/** Thẻ mới được đánh dấu 'đã biết': ôn lại sau ngần này ngày */
export const KNOWN_INTERVAL_DAYS = 14;
const DEFAULT_EASE = 2.5;
const MIN_EASE = 1.3;
const MAX_EASE = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export type MasteryLevel = 'new' | 'learning' | 'reviewing' | 'mastered';

export interface SrsState {
  intervalDays: number;
  easeFactor: number;
}

export interface SrsResult extends SrsState {
  nextReviewAt: Date;
  masteryLevel: MasteryLevel;
}

const clampEase = (e: number) => Math.min(MAX_EASE, Math.max(MIN_EASE, e));

export function masteryOf(intervalDays: number): MasteryLevel {
  if (intervalDays >= 21) return 'mastered';
  if (intervalDays >= 7) return 'reviewing';
  return 'learning';
}

/** Tính lần ôn kế tiếp. `state` null = thẻ chưa học lần nào. */
export function scheduleNext(
  state: SrsState | null,
  quality: SrsQuality,
  now: Date = new Date(),
): SrsResult {
  const prev = state?.intervalDays ?? 0;
  const ease = state?.easeFactor ?? DEFAULT_EASE;
  const isNew = prev === 0;

  if (quality === 'again') {
    return {
      intervalDays: 0,
      easeFactor: state ? clampEase(ease - 0.2) : ease,
      nextReviewAt: new Date(now.getTime() + RELEARN_MINUTES * 60 * 1000),
      masteryLevel: 'learning',
    };
  }

  if (quality === 'known' && isNew) {
    return {
      intervalDays: KNOWN_INTERVAL_DAYS,
      easeFactor: ease,
      nextReviewAt: new Date(now.getTime() + KNOWN_INTERVAL_DAYS * DAY_MS),
      masteryLevel: masteryOf(KNOWN_INTERVAL_DAYS),
    };
  }

  let interval: number;
  let nextEase = ease;
  const good = isNew ? 2 : Math.max(prev + 1, Math.round(prev * ease));
  if (quality === 'hard') {
    interval = isNew ? 1 : Math.max(prev + 1, Math.round(prev * 1.2));
    nextEase = clampEase(ease - 0.15);
  } else if (quality === 'good') {
    interval = good;
  } else {
    // easy, hoặc known ở thẻ đã có lịch ôn
    interval = isNew ? 4 : Math.max(good + 1, Math.round(prev * ease * 1.3));
    nextEase = clampEase(ease + 0.15);
  }

  return {
    intervalDays: interval,
    easeFactor: nextEase,
    nextReviewAt: new Date(now.getTime() + interval * DAY_MS),
    masteryLevel: masteryOf(interval),
  };
}

/** Nhãn hiện dưới nút chấm: "10 phút", "3 ngày", "2 tháng" */
export function intervalLabel(result: SrsResult): string {
  const d = result.intervalDays;
  if (d === 0) return `${RELEARN_MINUTES} phút`;
  if (d < 30) return `${d} ngày`;
  if (d < 365) return `${Math.round(d / 30)} tháng`;
  return `${Math.round((d / 365) * 10) / 10} năm`;
}

export function previewLabels(
  state: SrsState | null,
): Record<SrsQuality, string> {
  const now = new Date();
  return {
    again: intervalLabel(scheduleNext(state, 'again', now)),
    hard: intervalLabel(scheduleNext(state, 'hard', now)),
    good: intervalLabel(scheduleNext(state, 'good', now)),
    easy: intervalLabel(scheduleNext(state, 'easy', now)),
    known: intervalLabel(scheduleNext(state, 'known', now)),
  };
}
