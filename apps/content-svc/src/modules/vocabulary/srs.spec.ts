import { KNOWN_INTERVAL_DAYS, previewLabels, scheduleNext } from './srs';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-10-12T00:00:00Z');

describe('scheduleNext: "Tôi đã biết từ này" (known)', () => {
  it('thẻ mới: ôn lại sau 14 ngày, "đang ôn", hệ số dễ giữ nguyên', () => {
    const r = scheduleNext(null, 'known', now);
    expect(r.intervalDays).toBe(KNOWN_INTERVAL_DAYS);
    expect(r.nextReviewAt.getTime() - now.getTime()).toBe(14 * DAY);
    expect(r.masteryLevel).toBe('reviewing');
    expect(r.easeFactor).toBe(2.5);
  });

  it('dài hơn Dễ của thẻ mới (4 ngày) nhưng chưa thành "đã thuộc"', () => {
    expect(scheduleNext(null, 'known', now).intervalDays).toBeGreaterThan(
      scheduleNext(null, 'easy', now).intervalDays,
    );
    expect(scheduleNext(null, 'known', now).masteryLevel).not.toBe('mastered');
  });

  it('thẻ đã có lịch ôn: known tính như easy', () => {
    const state = { intervalDays: 30, easeFactor: 2.5 };
    expect(scheduleNext(state, 'known', now)).toEqual(
      scheduleNext(state, 'easy', now),
    );
  });

  it('ôn đúng lần đó thì khoảng ôn giãn tiếp và lên "đã thuộc"', () => {
    const first = scheduleNext(null, 'known', now);
    const second = scheduleNext(first, 'good', first.nextReviewAt);
    expect(second.intervalDays).toBeGreaterThan(first.intervalDays);
    expect(second.masteryLevel).toBe('mastered');
  });

  it('nhãn xem trước của thẻ mới có known = 14 ngày', () => {
    expect(previewLabels(null).known).toBe('14 ngày');
  });
});
