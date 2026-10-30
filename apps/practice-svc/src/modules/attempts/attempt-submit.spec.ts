/**
 * F9 – Nộp bài và chấm đáp án. Mỗi `it` là một ca UTCID trong scripts/testing/specs/F9.json
 * (sheet F9_NopBaiChamDiem của docs/testing/Lexgo_TestCase.xlsx); sửa ca ở một bên thì sửa cả hai.
 *
 * Đi đúng đường thật: UattemptsService.submitAttempt() → content-svc.client (fetchGrading, thử lại) →
 * UscoringService.scoreAttempt() → computeScaledScores(). Chỉ giả: fetch (content-svc, ai-svc), repo,
 * transaction, RabbitMQ, LearningPathsService. Đề không gắn kỳ thi → điểm theo công thức dự phòng.
 */
import {
  BadRequestException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import type { DataSource, Repository } from 'typeorm';
import {
  ContentSvcError,
  fetchGrading,
  type GradingData,
  type GradingQuestion,
} from '../../common/clients/content-svc.client';
import type { LearningPathsService } from '../learning-paths/learning-paths.service';
import { UscoringService } from '../scoring/scoring.service';
import { UattemptsService } from './attempts.service';
import type { SubmitAttemptDto } from './dto/submit-attempt.dto';
import type { Attempt } from './entities/attempt.entity';
import type { AttemptAnswer } from './entities/attempt-answer.entity';
import type { AttemptAnswerGrading } from './entities/attempt-answer-grading.entity';

const USER = '11111111-1111-4111-8111-111111111111';
const TEST = '22222222-2222-4222-8222-222222222222';
const ATTEMPT = '33333333-3333-4333-8333-333333333333';
const REC = '44444444-4444-4444-8444-444444444444';

/** Câu chấm được: lựa chọn của phiên bản hiện hành mang nhãn A–D (id lựa chọn ≠ nhãn) */
const question = (
  part: number,
  correctLabel: string | null,
  over: Partial<GradingQuestion> = {},
): GradingQuestion => ({
  part,
  skill: part <= 4 ? 'listening' : 'reading',
  pool: 'practice',
  difficulty: 'medium',
  grammarTopicIds: part === 5 ? [7] : [],
  vocabTopicId: null,
  vocabTopicIds: [],
  formatIds: part <= 4 ? [3] : [],
  revisionId: 'rev-2',
  correctLabel,
  choiceLabels: { [`${part}a`]: 'A', [`${part}b`]: 'B', [`${part}c`]: 'C' },
  ...over,
});

/** Đề 2 câu Nghe (Part 1) + 2 câu Đọc (Part 5), không gắn kỳ thi */
const grading = (
  questions: Record<string, GradingQuestion> = {
    q1: question(1, 'B'),
    q2: question(1, 'A'),
    q3: question(5, 'C'),
    q4: question(5, 'A'),
  },
): GradingData => ({
  test: {
    id: TEST,
    examId: null,
    partCounts: [
      { part: 1, skill: 'listening', n: 2 },
      { part: 5, skill: 'reading', n: 2 },
    ],
  },
  questions,
});

const dto = (over: Partial<SubmitAttemptDto> = {}): SubmitAttemptDto => ({
  examId: TEST,
  mode: 'practice',
  scope: 'full',
  submittedAt: '2026-10-30T03:00:00.000Z',
  answers: [
    { questionId: 'q1', selectedChoiceId: '1b', timeSpent: 12 }, // đúng
    { questionId: 'q2', selectedChoiceId: '1c', timeSpent: 9 }, // sai
    { questionId: 'q3', selectedChoiceId: '5c', timeSpent: 20 }, // đúng
    { questionId: 'q4', timeSpent: 4 }, // bỏ trống
  ],
  ...over,
});

const json = (status: number, body: unknown = {}) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  }) as Response;

type Reply = Response | Error;

/**
 * Hệ thống giả quanh hai service thật. `content`: các phản hồi lần lượt của content-svc
 * (/internal/grading); hết danh sách thì lặp lại phản hồi cuối.
 */
function world(content: Reply[] = [json(200, grading())]) {
  const attempts: Attempt[] = [];
  const answers: AttemptAnswer[] = [];
  const saved: { entity: string; rows: unknown[] }[] = [];

  /** Các lần gọi fetch: [url, body đã parse] */
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const contentCalls = () =>
    calls.filter((c) => c.url.includes('/internal/grading'));
  const fetchMock = jest.fn((url: string, init?: RequestInit) => {
    calls.push({
      url,
      body: JSON.parse(
        typeof init?.body === 'string' ? init.body : '{}',
      ) as Record<string, unknown>,
    });
    if (!url.includes('/internal/grading')) return Promise.resolve(json(200)); // ai-svc
    const reply =
      content[Math.min(contentCalls().length - 1, content.length - 1)];
    return reply instanceof Error
      ? Promise.reject(reply)
      : Promise.resolve(reply);
  });
  global.fetch = fetchMock;

  const attemptRepo = {
    create: jest.fn((x: Partial<Attempt>) => ({ ...x }) as Attempt),
    save: jest.fn((a: Attempt) => {
      a.id = ATTEMPT;
      attempts.push(a);
      return Promise.resolve(a);
    }),
    findOne: jest.fn(({ where }: { where: { id: string } }) =>
      Promise.resolve(attempts.find((a) => a.id === where.id) ?? null),
    ),
  };
  const answerRepo = {
    create: jest.fn((x: Partial<AttemptAnswer>) => ({ ...x }) as AttemptAnswer),
    save: jest.fn((rows: AttemptAnswer[]) => {
      answers.push(...rows);
      return Promise.resolve(rows);
    }),
    find: jest.fn(() => Promise.resolve(answers)),
  };
  const gradingRepo = {
    create: jest.fn((x: Partial<AttemptAnswerGrading>) => ({ ...x })),
  };
  const manager = {
    save: jest.fn((entity: { name: string }, rows: unknown[]) => {
      saved.push({ entity: entity.name, rows });
      return Promise.resolve(rows);
    }),
    create: jest.fn((_entity: unknown, x: unknown) => x),
    query: jest.fn(() => Promise.resolve([])), // không gắn kỳ thi → không tra bảng
  };
  const dataSource = {
    transaction: jest.fn((cb: (m: typeof manager) => unknown) => cb(manager)),
  };
  const learningPaths = {
    processAttemptSubmitted: jest.fn(() => Promise.resolve(false)),
  };
  const rabbit = { emit: jest.fn<void, [string, Record<string, unknown>]>() };

  const scoring = new UscoringService(
    dataSource as unknown as DataSource,
    attemptRepo as unknown as Repository<Attempt>,
    answerRepo as unknown as Repository<AttemptAnswer>,
    gradingRepo as unknown as Repository<AttemptAnswerGrading>,
  );
  const service = new UattemptsService(
    attemptRepo as unknown as Repository<Attempt>,
    answerRepo as unknown as Repository<AttemptAnswer>,
    scoring,
    learningPaths as unknown as LearningPathsService,
    rabbit as unknown as ClientProxy,
  );

  return {
    service,
    scoring,
    fetchMock,
    attemptRepo,
    answerRepo,
    learningPaths,
    rabbit,
    answers,
    /** Hàng đã ghi theo entity trong transaction chấm điểm */
    savedOf: (entity: string) =>
      saved.filter((s) => s.entity === entity).flatMap((s) => s.rows),
    /** Body của lần gọi content-svc thứ i */
    contentBody: (i = 0) => contentCalls()[i].body,
    contentCallCount: () => contentCalls().length,
    aiCalls: () => calls.filter((c) => c.url.includes('/coach/')),
    emitted: () => rabbit.emit.mock.calls[0]?.[1],
  };
}

const answerOf = (w: ReturnType<typeof world>, id: string) =>
  w.answers.find((a) => a.questionId === id)!;

const scoresOf = (w: ReturnType<typeof world>) =>
  Object.fromEntries(
    w.savedOf('AttemptScore').map((r) => {
      const row = r as { skill: string; score: number };
      return [row.skill, row.score];
    }),
  );

async function rejection(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error('Mong đợi lỗi nhưng không có');
}

const realFetch = global.fetch;

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
  global.fetch = realFetch;
});

describe('F9 – Nộp bài và chấm đáp án', () => {
  describe('submitAttempt(): nộp bài', () => {
    it('UTCID01: nộp bài đủ 4 câu → lưu bài, chấm 2/2 + 1/2, gửi attempt.submitted', async () => {
      const w = world();
      const res = await w.service.submitAttempt(dto(), USER);

      expect(res).toMatchObject({ success: true, attemptId: ATTEMPT });
      expect(w.attemptRepo.save).toHaveBeenCalledTimes(1);
      expect(w.answers).toHaveLength(4);
      expect(res.scores).toMatchObject({
        raw: { listening: 1, reading: 1 },
        scaled: { listeningScaled: 250, readingScaled: 250, totalScaled: 500 },
      });
      expect(w.rabbit.emit).toHaveBeenCalledWith(
        'attempt.submitted',
        expect.objectContaining({
          userId: USER,
          attemptId: ATTEMPT,
          mode: 'practice',
          scope: 'full',
          submittedAt: '2026-10-30T03:00:00.000Z',
          scores: {
            listeningScaled: 250,
            readingScaled: 250,
            totalScaled: 500,
          },
        }),
      );
      const sent = w.emitted().answers as Record<string, unknown>[];
      expect(sent.map((a) => [a.questionId, a.isCorrect])).toEqual([
        ['q1', true],
        ['q2', false],
        ['q3', true],
        ['q4', false],
      ]);
      expect(sent[2]).toMatchObject({
        partId: 5,
        grammarTopicId: 7,
        pool: 'practice',
        timeSpentSeconds: 20,
      });
      expect(w.learningPaths.processAttemptSubmitted).toHaveBeenCalledWith(
        USER,
        TEST,
        500,
      );
    });

    it('UTCID02: content-svc trả 404 (đề / câu không đúng) → 400, không lưu gì', async () => {
      const w = world([json(404)]);
      const e = await rejection(w.service.submitAttempt(dto(), USER));

      expect(e).toBeInstanceOf(BadRequestException);
      expect((e as BadRequestException).message).toBe(
        'Bài nộp không hợp lệ (đề hoặc câu hỏi không đúng).',
      );
      expect(w.contentCallCount()).toBe(1);
      expect(w.attemptRepo.save).not.toHaveBeenCalled();
      expect(w.answerRepo.save).not.toHaveBeenCalled();
      expect(w.rabbit.emit).not.toHaveBeenCalled();
    });

    it('UTCID03: content-svc trả 503 cả 2 lần → 503, không lưu gì', async () => {
      const w = world([json(503)]);
      const e = await rejection(w.service.submitAttempt(dto(), USER));

      expect(e).toBeInstanceOf(ServiceUnavailableException);
      expect((e as Error).message).toMatch(/Bài làm vẫn được giữ/);
      expect(w.contentCallCount()).toBe(2);
      expect(w.attemptRepo.save).not.toHaveBeenCalled();
      expect(w.rabbit.emit).not.toHaveBeenCalled();
    });

    it('UTCID04: không gọi được content-svc (mất kết nối) → 503, không lưu gì', async () => {
      const w = world([new TypeError('fetch failed')]);
      const e = await rejection(w.service.submitAttempt(dto(), USER));

      expect(e).toBeInstanceOf(ServiceUnavailableException);
      expect(w.contentCallCount()).toBe(2);
      expect(w.attemptRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID05: content-svc 503 lần đầu, lần thử lại 200 → nộp được bình thường', async () => {
      const w = world([json(503), json(200, grading())]);
      const res = await w.service.submitAttempt(dto(), USER);

      expect(w.contentCallCount()).toBe(2);
      expect(res.success).toBe(true);
      expect(w.rabbit.emit).toHaveBeenCalledTimes(1);
    });

    it('UTCID06: có câu thiếu questionId → bỏ câu đó, không gửi id rỗng sang content-svc', async () => {
      const w = world();
      const answers = [
        ...dto().answers,
        { questionId: '', selectedChoiceId: '1a', timeSpent: 3 },
      ];
      await w.service.submitAttempt(dto({ answers }), USER);

      expect(w.contentBody().questionIds).toEqual(['q1', 'q2', 'q3', 'q4']);
      expect(w.answers.map((a) => a.questionId)).toEqual([
        'q1',
        'q2',
        'q3',
        'q4',
      ]);
    });

    it('UTCID07: không trả lời câu nào → vẫn lưu lượt làm, không có điểm, event gửi answers rỗng', async () => {
      const w = world([json(200, grading({}))]);
      const res = await w.service.submitAttempt(dto({ answers: [] }), USER);

      expect(w.attemptRepo.save).toHaveBeenCalledTimes(1);
      expect(w.answerRepo.save).not.toHaveBeenCalled();
      expect(res.scores).toBeUndefined();
      expect(w.emitted()).toMatchObject({ answers: [], scores: undefined });
      expect(w.learningPaths.processAttemptSubmitted).toHaveBeenCalledWith(
        USER,
        TEST,
        0,
      );
    });

    it('UTCID08: totalTimeSpent = 600 → startedAt sớm hơn submittedAt 600 giây', async () => {
      const w = world();
      await w.service.submitAttempt(dto({ totalTimeSpent: 600 }), USER);

      const a = w.attemptRepo.create.mock.calls[0][0];
      expect(a.submittedAt).toEqual(new Date('2026-10-30T03:00:00.000Z'));
      expect(a.startedAt).toEqual(new Date('2026-10-30T02:50:00.000Z'));
      expect(w.emitted().totalTimeSpent).toBe(600);
    });

    it('UTCID09: không gửi totalTimeSpent → startedAt = submittedAt, thời gian 0', async () => {
      const w = world();
      await w.service.submitAttempt(dto(), USER);

      const a = w.attemptRepo.create.mock.calls[0][0];
      expect(a.startedAt).toEqual(a.submittedAt);
      expect(w.emitted().totalTimeSpent).toBe(0);
    });

    it('UTCID10: cập nhật lộ trình lỗi → chỉ ghi log, bài vẫn nộp và vẫn gửi event', async () => {
      const w = world();
      w.learningPaths.processAttemptSubmitted.mockRejectedValue(
        new Error('db down'),
      );
      const res = await w.service.submitAttempt(dto(), USER);

      expect(res.success).toBe(true);
      expect(w.rabbit.emit).toHaveBeenCalledTimes(1);
    });

    it('UTCID11: bài mở từ gợi ý AI Coach (recommendationId là UUID) → báo ai-svc đã làm xong', async () => {
      const w = world();
      await w.service.submitAttempt(dto({ recommendationId: REC }), USER);

      const calls = w.aiCalls();
      expect(calls).toHaveLength(1);
      expect(calls[0].url).toMatch(
        new RegExp(`/coach/internal/recommendations/${REC}/completed$`),
      );
      expect(calls[0].body).toEqual({
        user_id: USER,
        attempt_id: ATTEMPT,
      });
    });

    it('UTCID12: recommendationId không phải UUID → không gọi ai-svc', async () => {
      const w = world();
      await w.service.submitAttempt(dto({ recommendationId: 'rec-123' }), USER);

      expect(w.aiCalls()).toHaveLength(0);
    });
  });

  describe('scoreAttempt(): chấm theo đáp án của phiên bản câu', () => {
    it('UTCID13: chọn lựa chọn mang nhãn đúng của phiên bản → đúng, lưu phiên bản + thông tin câu', async () => {
      const w = world();
      await w.service.submitAttempt(dto(), USER);

      const q1 = answerOf(w, 'q1');
      expect(q1).toMatchObject({
        isCorrect: true,
        questionRevisionId: 'rev-2',
        partNumber: 1,
        skill: 'listening',
        pool: 'practice',
      });
      const g = w
        .savedOf('AttemptAnswerGrading')
        .find(
          (r) => (r as { attemptAnswer: AttemptAnswer }).attemptAnswer === q1,
        );
      expect(g).toMatchObject({
        rawScore: 1,
        maxRawScore: 1,
        feedback: 'Correct',
      });
    });

    it('UTCID14: chọn sai nhãn → sai, điểm câu 0', async () => {
      const w = world();
      await w.service.submitAttempt(dto(), USER);

      const q2 = answerOf(w, 'q2');
      expect(q2.isCorrect).toBe(false);
      const g = w
        .savedOf('AttemptAnswerGrading')
        .find(
          (r) => (r as { attemptAnswer: AttemptAnswer }).attemptAnswer === q2,
        );
      expect(g).toMatchObject({ rawScore: 0, feedback: 'Incorrect' });
    });

    it('UTCID15: bỏ trống câu → tính là sai', async () => {
      const w = world();
      await w.service.submitAttempt(dto(), USER);

      expect(answerOf(w, 'q4').isCorrect).toBe(false);
    });

    it('UTCID16: id lựa chọn không thuộc phiên bản hiện hành → sai', async () => {
      const w = world();
      await w.service.submitAttempt(
        dto({ answers: [{ questionId: 'q1', selectedChoiceId: 'old-b' }] }),
        USER,
      );

      expect(answerOf(w, 'q1').isCorrect).toBe(false);
    });

    it('UTCID17: câu chưa có đáp án (correctLabel null) → không chấm, không vào event', async () => {
      const w = world([
        json(
          200,
          grading({
            q1: question(1, 'B'),
            q2: question(1, null, { revisionId: null }),
          }),
        ),
      ]);
      const res = await w.service.submitAttempt(
        dto({
          answers: [
            { questionId: 'q1', selectedChoiceId: '1b' },
            { questionId: 'q2', selectedChoiceId: '1a' },
          ],
        }),
        USER,
      );

      expect(answerOf(w, 'q2').isCorrect).toBeUndefined();
      expect(w.savedOf('AttemptAnswerGrading')).toHaveLength(1);
      const detailed = (
        res.scores as { detailedAnswers: { questionId: string }[] }
      ).detailedAnswers;
      expect(detailed.map((a) => a.questionId)).toEqual(['q1']);
    });

    it('UTCID18: chỉ làm phần Nghe (scope listening) → chỉ ghi điểm Nghe, không có tổng', async () => {
      const w = world();
      await w.service.submitAttempt(
        dto({
          scope: 'listening',
          answers: dto().answers.slice(0, 2),
        }),
        USER,
      );

      expect(scoresOf(w)).toEqual({ listening: 250 });
    });

    it('UTCID19: Full test → ghi 3 dòng điểm Nghe, Đọc, tổng', async () => {
      const w = world();
      await w.service.submitAttempt(dto(), USER);

      expect(scoresOf(w)).toEqual({
        listening: 250,
        reading: 250,
        total: 500,
      });
    });

    it('UTCID20: lượt làm không tồn tại → không chấm, không ghi gì', async () => {
      const w = world();
      const res: unknown = await w.scoring.scoreAttempt('khong-co', grading());

      expect(res).toBeUndefined();
      expect(w.savedOf('AttemptScore')).toHaveLength(0);
    });

    it('UTCID21: chấm lại không truyền dữ liệu chấm → tự gọi content-svc với đề + câu của lượt', async () => {
      const w = world();
      await w.service.submitAttempt(dto(), USER);
      await w.scoring.scoreAttempt(ATTEMPT);

      expect(w.contentCallCount()).toBe(2);
      expect(w.contentBody(1)).toEqual({
        testId: TEST,
        questionIds: ['q1', 'q2', 'q3', 'q4'],
      });
    });
  });

  describe('fetchGrading(): gọi content-svc', () => {
    it('UTCID22: id câu trùng → gửi một lần; không có đề → không gửi testId', async () => {
      const w = world();
      await fetchGrading(null, ['q1', 'q2', 'q1']);

      expect(w.contentBody()).toEqual({ questionIds: ['q1', 'q2'] });
    });

    it('UTCID23: content-svc trả 404 → ném ContentSvcError 404 ngay, không thử lại', async () => {
      const w = world([json(404)]);
      const e = await rejection(fetchGrading(TEST, ['q1']));

      expect(e).toBeInstanceOf(ContentSvcError);
      expect((e as ContentSvcError).status).toBe(404);
      expect(w.contentCallCount()).toBe(1);
    });

    it('UTCID24: mất kết nối cả 2 lần → ContentSvcError status 0', async () => {
      const w = world([new TypeError('fetch failed')]);
      const e = await rejection(fetchGrading(TEST, ['q1']));

      expect(e).toBeInstanceOf(ContentSvcError);
      expect((e as ContentSvcError).status).toBe(0);
      expect(w.contentCallCount()).toBe(2);
    });
  });
});
