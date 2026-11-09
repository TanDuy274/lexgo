/**
 * F14 – Cập nhật tiến độ lộ trình. Mỗi `it` là một ca UTCID trong scripts/testing/specs/F14.json
 * (sheet F14_TienDoLoTrinh của docs/testing/Lexgo_TestCase.xlsx); sửa ca ở một bên thì sửa cả hai.
 *
 * Gọi thẳng LearningPathsService thật: processAttemptSubmitted() (lúc nộp bài), recordProgress() (C4,
 * analytics gọi), recordDictationProgress() (C4b, content-svc gọi), completeTaskManually() (C7), và qua
 * chúng advanceIfModuleDone() + requestReplan() (C5). Chỉ giả: repo, transaction, fetch (ai-svc).
 * Ca có Defect ID dùng `it.failing`: CI không đỏ, sửa xong code thì test báo lỗi để gỡ đánh dấu.
 */
import {
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';
import { LearningPath } from './entities/learning-path.entity';
import { LearningPathModule } from './entities/learning-path-module.entity';
import { LearningPathTask } from './entities/learning-path-task.entity';
import { LearningPathsService } from './learning-paths.service';

const USER = '11111111-1111-4111-8111-111111111111';
const GOAL = '22222222-2222-4222-8222-222222222222';
const PATH = '33333333-3333-4333-8333-333333333333';
const TEST = '44444444-4444-4444-8444-444444444444'; // đề T
const TEST2 = '55555555-5555-4555-8555-555555555555'; // đề T2
const VOCAB = '66666666-6666-4666-8666-666666666666';
const LESSON = '77777777-7777-4777-8777-777777777777';
const M1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const M2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

/** id task t<n> (UUID, vì C7 kiểm UUID) */
const tid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const task = (n: number, over: Partial<LearningPathTask>): LearningPathTask =>
  ({
    id: tid(n),
    moduleId: M1,
    orderIndex: n,
    taskType: 'lesson',
    referenceId: null,
    dimensionType: null,
    dimensionId: null,
    dimensionName: null,
    difficulty: null,
    nQuestions: null,
    baselineMasteryPct: null,
    targetMasteryPct: null,
    attemptsCount: 0,
    status: 'pending',
    isLocked: false,
    scoreAchieved: null,
    ...over,
  }) as LearningPathTask;

const targeted = (
  n: number,
  dimensionType: string,
  dimensionId: number,
  target: number,
  over: Partial<LearningPathTask> = {},
) =>
  task(n, {
    taskType: 'targeted_practice',
    dimensionType,
    dimensionId,
    dimensionName: `${dimensionType} ${dimensionId}`,
    difficulty: 'medium',
    nQuestions: 10,
    baselineMasteryPct: 40,
    targetMasteryPct: target,
    ...over,
  });

/** Chặng 1 chuẩn: t1–t8 (orderIndex tăng dần như findOne trả về) */
const stdTasks = () => [
  targeted(1, 'part', 5, 60), // Part 5, mục tiêu 60%
  targeted(2, 'part', 5, 70), // Part 5, mục tiêu 70% (tăng dần)
  targeted(3, 'grammar_topic', 12, 55, { nQuestions: 3 }), // chủ điểm chỉ có 3 câu
  targeted(4, 'listening_format', 4, 50, { nQuestions: 8 }),
  task(5, { taskType: 'mini_test', referenceId: TEST }),
  task(6, {
    taskType: 'dictation',
    referenceId: TEST,
    dimensionType: 'part',
    dimensionId: 3,
    dimensionName: 'Part 3',
    nQuestions: 12,
  }),
  task(7, { taskType: 'vocab_practice', referenceId: VOCAB }),
  task(8, { taskType: 'lesson', referenceId: LESSON }),
];

/** Đánh dấu xong mọi task trừ các task có số thứ tự trong `keep` */
const doneExcept = (tasks: LearningPathTask[], ...keep: number[]) => {
  for (const t of tasks) {
    if (!keep.includes(t.orderIndex)) t.status = 'completed';
  }
  return tasks;
};

interface WorldOpts {
  /** Task chặng 1 (mặc định stdTasks()) */
  tasks?: LearningPathTask[];
  /** Task chặng 2 (khóa); null = chặng 1 là chặng cuối */
  next?: LearningPathTask[] | null;
  title?: string;
  targetScore?: number | null;
  /** false = học viên không có lộ trình active */
  active?: boolean;
  /** Request khác đã đóng chặng 1 trước (update có điều kiện không đổi hàng nào) */
  closedElsewhere?: boolean;
  /** Phản hồi lần lượt của ai-svc (C5); hết danh sách thì lặp lại phản hồi cuối */
  ai?: number[];
}

function world(opts: WorldOpts = {}) {
  const m1Tasks = opts.tasks ?? stdTasks();
  const m2Tasks =
    opts.next === undefined
      ? [
          task(9, {
            moduleId: M2,
            taskType: 'vocab_practice',
            referenceId: VOCAB,
            isLocked: true,
            orderIndex: 1,
          }),
        ]
      : opts.next;
  const modules = [
    {
      id: M1,
      pathId: PATH,
      orderIndex: 1,
      title: opts.title ?? 'Chặng 1: Part 5',
      status: 'in_progress',
      tasks: m1Tasks,
    },
    ...(m2Tasks
      ? [
          {
            id: M2,
            pathId: PATH,
            orderIndex: 2,
            title: 'Chặng 2',
            status: 'locked',
            tasks: m2Tasks,
          },
        ]
      : []),
  ] as LearningPathModule[];
  const path = {
    id: PATH,
    userId: USER,
    goalId: GOAL,
    status: 'active',
    targetScore: opts.targetScore === undefined ? 650 : opts.targetScore,
    targetDate: '2026-12-20',
    dailyMinutes: 30,
    modules,
  } as LearningPath;

  const pathRepo = {
    findOne: jest.fn(
      ({ where }: { where: { userId?: string; status?: string } }) =>
        Promise.resolve(
          opts.active !== false &&
            where.userId === USER &&
            where.status === 'active'
            ? path
            : null,
        ),
    ),
  };
  const saved: LearningPathTask[] = [];
  const taskRepo = {
    save: jest.fn((t: LearningPathTask) => {
      saved.push({ ...t });
      return Promise.resolve(t);
    }),
  };

  /** Các lệnh update trong transaction đóng chặng: [bảng, điều kiện, giá trị] */
  const updates: [string, Record<string, unknown>, Record<string, unknown>][] =
    [];
  const manager = {
    update: jest.fn(
      (
        entity: unknown,
        where: Record<string, unknown>,
        values: Record<string, unknown>,
      ) => {
        const table =
          entity === LearningPathModule
            ? 'module'
            : entity === LearningPathTask
              ? 'task'
              : entity === LearningPath
                ? 'path'
                : '?';
        updates.push([table, where, values]);
        const affected =
          table === 'module' &&
          where.status === 'in_progress' &&
          opts.closedElsewhere
            ? 0
            : 1;
        return Promise.resolve({ affected });
      },
    ),
  };
  const dataSource = {
    transaction: jest.fn((cb: (m: typeof manager) => unknown) => cb(manager)),
  };

  const aiReplies = opts.ai ?? [202];
  const aiCalls: { url: string; init: RequestInit }[] = [];
  global.fetch = jest.fn((url: string, init: RequestInit) => {
    aiCalls.push({ url, init });
    const status =
      aiReplies[Math.min(aiCalls.length - 1, aiReplies.length - 1)];
    return Promise.resolve({ ok: status < 300, status } as Response);
  });

  const service = new LearningPathsService(
    pathRepo as unknown as Repository<LearningPath>,
    {} as Repository<LearningPathModule>,
    taskRepo as unknown as Repository<LearningPathTask>,
    dataSource as unknown as DataSource,
  );

  const t = (n: number) =>
    [...m1Tasks, ...(m2Tasks ?? [])].find((x) => x.id === tid(n))!;
  return {
    service,
    path,
    modules,
    t,
    saved,
    updates,
    pathRepo,
    taskRepo,
    dataSource,
    aiCalls,
    /** Chặng 1 đã đóng + chặng 2 mở + bỏ khóa task chặng 2 */
    openedNext: () =>
      expect(updates).toEqual([
        ['module', { id: M1, status: 'in_progress' }, { status: 'completed' }],
        ['module', { id: M2 }, { status: 'in_progress' }],
        ['task', { moduleId: M2, isLocked: true }, { isLocked: false }],
      ]),
  };
}

const EMPTY = {
  completedTaskIds: [],
  moduleCompleted: false,
  pathCompleted: false,
  replanRequested: false,
};

/** Cho các lệnh fire-and-forget (C5) chạy xong */
const flush = () => new Promise((r) => setImmediate(r));

async function rejection(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error('Mong đợi lỗi nhưng hàm chạy xong');
}

beforeEach(() => {
  process.env.INTERNAL_SECRET = 'test-internal-secret';
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('F14 – Cập nhật tiến độ lộ trình', () => {
  describe('processAttemptSubmitted(): nộp đề', () => {
    it('UTCID01: nộp đúng đề của task Mini test → task xong, ghi điểm bài', async () => {
      const w = world();
      expect(await w.service.processAttemptSubmitted(USER, TEST, 650)).toBe(
        true,
      );

      expect(w.t(5)).toMatchObject({ status: 'completed', scoreAchieved: 650 });
      expect(w.t(5).completedAt).toBeInstanceOf(Date);
      expect(w.saved.map((s) => s.id)).toEqual([tid(5)]);
      expect(w.dataSource.transaction).not.toHaveBeenCalled();
    });

    it('UTCID02: không có lộ trình active → false, không lưu', async () => {
      const w = world({ active: false });
      expect(await w.service.processAttemptSubmitted(USER, TEST, 650)).toBe(
        false,
      );
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID03: đề không khớp task nào → false, không lưu', async () => {
      const w = world();
      expect(await w.service.processAttemptSubmitted(USER, TEST2, 650)).toBe(
        false,
      );
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID04: task đề đã xong → false, giữ điểm cũ', async () => {
      const tasks = stdTasks();
      Object.assign(tasks[4], { status: 'completed', scoreAchieved: 500 });
      const w = world({ tasks });
      expect(await w.service.processAttemptSubmitted(USER, TEST, 650)).toBe(
        false,
      );
      expect(w.t(5).scoreAchieved).toBe(500);
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID05: chỉ có task nghe chép trỏ tới đề → không đánh dấu (nghe chép xong theo số câu)', async () => {
      const w = world({
        tasks: stdTasks().filter((x) => x.taskType !== 'mini_test'),
      });
      expect(await w.service.processAttemptSubmitted(USER, TEST, 650)).toBe(
        false,
      );
      expect(w.t(6)).toMatchObject({ status: 'pending', scoreAchieved: null });
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID06: task đề là task cuối chưa xong → task xong nhưng KHÔNG đóng chặng (để C4 đóng)', async () => {
      const w = world({ tasks: doneExcept(stdTasks(), 5) });
      expect(await w.service.processAttemptSubmitted(USER, TEST, 650)).toBe(
        true,
      );
      expect(w.t(5).status).toBe('completed');
      expect(w.modules[0].status).toBe('in_progress');
      expect(w.dataSource.transaction).not.toHaveBeenCalled();
    });

    it('UTCID07: task đề nằm ở chặng còn khóa → false, không lưu', async () => {
      const w = world({
        next: [
          task(9, {
            moduleId: M2,
            taskType: 'mini_test',
            referenceId: TEST2,
            orderIndex: 1,
          }),
        ],
      });
      expect(await w.service.processAttemptSubmitted(USER, TEST2, 650)).toBe(
        false,
      );
      expect(w.t(9).status).toBe('pending');
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('recordProgress(): C4 – tiến độ theo mastery', () => {
    it('UTCID08: mastery Part 5 vượt mục tiêu cả t1 lẫn t2 → chỉ đóng t1, điểm làm tròn 2 chữ số', async () => {
      const w = world();
      const res = await w.service.recordProgress({
        userId: USER,
        attemptId: 'a1',
        scope: 'targeted',
        mastery: [
          {
            dimensionType: 'part',
            dimensionId: 5,
            masteryPct: 75.456,
            nAnswers: 10,
          },
        ],
      });

      expect(res).toEqual({ ...EMPTY, completedTaskIds: [tid(1)] });
      expect(w.t(1)).toMatchObject({
        status: 'completed',
        scoreAchieved: 75.46,
      });
      expect(w.t(1).completedAt).toBeInstanceOf(Date);
      expect(w.t(2).status).toBe('pending');
      expect(w.saved.map((s) => s.id)).toEqual([tid(1)]);
    });

    it('UTCID09: Full test đạt mục tiêu → vẫn đóng task (đạt mục tiêu bất kể scope)', async () => {
      const w = world();
      const res = await w.service.recordProgress({
        userId: USER,
        scope: 'full',
        mastery: [
          {
            dimensionType: 'part',
            dimensionId: 5,
            masteryPct: 62,
            nAnswers: 40,
          },
        ],
      });
      expect(res.completedTaskIds).toEqual([tid(1)]);
      expect(w.t(1)).toMatchObject({ status: 'completed', scoreAchieved: 62 });
    });

    it('UTCID10: luyện đúng chiều 5 câu, chưa đạt → tính 1 lượt, task chưa xong', async () => {
      const w = world();
      const res = await w.service.recordProgress({
        userId: USER,
        scope: 'targeted',
        mastery: [
          {
            dimensionType: 'part',
            dimensionId: 5,
            masteryPct: 50,
            nAnswers: 5,
          },
        ],
      });
      expect(res).toEqual(EMPTY);
      expect(w.t(1)).toMatchObject({
        status: 'pending',
        attemptsCount: 1,
        scoreAchieved: null,
      });
      expect(w.saved.map((s) => s.id)).toEqual([tid(1)]);
    });

    it('UTCID11: task đã có 2 lượt, thêm lượt thứ 3 chưa đạt → vẫn đóng task, ghi mastery thật', async () => {
      const tasks = stdTasks();
      tasks[0].attemptsCount = 2;
      const w = world({ tasks });
      const res = await w.service.recordProgress({
        userId: USER,
        scope: 'targeted',
        mastery: [
          {
            dimensionType: 'part',
            dimensionId: 5,
            masteryPct: 50,
            nAnswers: 5,
          },
        ],
      });
      expect(res.completedTaskIds).toEqual([tid(1)]);
      expect(w.t(1)).toMatchObject({
        status: 'completed',
        attemptsCount: 3,
        scoreAchieved: 50,
      });
    });

    it('UTCID12: luyện đúng chiều nhưng chỉ 4 câu → không tính lượt, không lưu', async () => {
      const w = world();
      await w.service.recordProgress({
        userId: USER,
        scope: 'targeted',
        mastery: [
          {
            dimensionType: 'part',
            dimensionId: 5,
            masteryPct: 50,
            nAnswers: 4,
          },
        ],
      });
      expect(w.t(1).attemptsCount).toBe(0);
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID13: chủ điểm chỉ có 3 câu, bài có 3 câu → tính lượt (ngưỡng min(5, n_questions))', async () => {
      const w = world();
      await w.service.recordProgress({
        userId: USER,
        scope: 'targeted',
        mastery: [
          {
            dimensionType: 'grammar_topic',
            dimensionId: 12,
            masteryPct: 40,
            nAnswers: 3,
          },
        ],
      });
      expect(w.t(3)).toMatchObject({ status: 'pending', attemptsCount: 1 });
    });

    it('UTCID14: dạng câu Nghe, bài có 1 câu đúng dạng → tính lượt', async () => {
      const w = world();
      await w.service.recordProgress({
        userId: USER,
        scope: 'targeted',
        mastery: [
          {
            dimensionType: 'listening_format',
            dimensionId: 4,
            masteryPct: 30,
            nAnswers: 1,
          },
        ],
      });
      expect(w.t(4)).toMatchObject({ status: 'pending', attemptsCount: 1 });
    });

    it('UTCID15: Full test chưa đạt mục tiêu (40 câu Part 5) → không tính lượt', async () => {
      const w = world();
      await w.service.recordProgress({
        userId: USER,
        scope: 'full',
        mastery: [
          {
            dimensionType: 'part',
            dimensionId: 5,
            masteryPct: 50,
            nAnswers: 40,
          },
        ],
      });
      expect(w.t(1).attemptsCount).toBe(0);
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID16: masteryPct không phải số → bỏ qua chiều đó', async () => {
      const w = world();
      const res = await w.service.recordProgress({
        userId: USER,
        scope: 'targeted',
        mastery: [
          {
            dimensionType: 'part',
            dimensionId: 5,
            masteryPct: 'abc' as unknown as number,
            nAnswers: 10,
          },
        ],
      });
      expect(res).toEqual(EMPTY);
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID17: chiều không có task trong chặng (Part 7) → không đổi gì', async () => {
      const w = world();
      const res = await w.service.recordProgress({
        userId: USER,
        scope: 'targeted',
        mastery: [
          {
            dimensionType: 'part',
            dimensionId: 7,
            masteryPct: 90,
            nAnswers: 10,
          },
        ],
      });
      expect(res).toEqual(EMPTY);
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID18: không có userId → kết quả rỗng, không đọc lộ trình', async () => {
      const w = world();
      const res = await w.service.recordProgress({ userId: '' });
      expect(res).toEqual(EMPTY);
      expect(w.pathRepo.findOne).not.toHaveBeenCalled();
    });

    it('UTCID19: không có lộ trình active → kết quả rỗng', async () => {
      const w = world({ active: false });
      const res = await w.service.recordProgress({
        userId: USER,
        scope: 'targeted',
        mastery: [
          {
            dimensionType: 'part',
            dimensionId: 5,
            masteryPct: 90,
            nAnswers: 10,
          },
        ],
      });
      expect(res).toEqual(EMPTY);
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID20: mastery rỗng, mọi task chặng 1 đã xong → đóng chặng 1, mở chặng 2', async () => {
      const w = world({ tasks: doneExcept(stdTasks()) });
      const res = await w.service.recordProgress({
        userId: USER,
        scope: 'full',
        mastery: [],
      });

      expect(res).toEqual({ ...EMPTY, moduleCompleted: true });
      w.openedNext();
      expect(w.modules[0].status).toBe('completed');
      expect(w.path.status).toBe('active');
      expect(w.aiCalls).toHaveLength(0);
    });

    it('UTCID21: xong task cuối của chặng cuối (lộ trình thường) → lộ trình completed, không gọi ai-svc', async () => {
      const w = world({ tasks: doneExcept(stdTasks(), 1), next: null });
      const res = await w.service.recordProgress({
        userId: USER,
        scope: 'targeted',
        mastery: [
          {
            dimensionType: 'part',
            dimensionId: 5,
            masteryPct: 75,
            nAnswers: 10,
          },
        ],
      });
      await flush();

      expect(res).toEqual({
        completedTaskIds: [tid(1)],
        moduleCompleted: true,
        pathCompleted: true,
        replanRequested: false,
      });
      expect(w.updates).toEqual([
        ['module', { id: M1, status: 'in_progress' }, { status: 'completed' }],
        [
          'path',
          { id: PATH },
          { status: 'completed', endDate: w.updates[1]?.[2].endDate },
        ],
      ]);
      expect(w.updates[1][2].endDate).toBeInstanceOf(Date);
      expect(w.path.status).toBe('completed');
      expect(w.aiCalls).toHaveLength(0);
    });

    const diagnostic = (over: WorldOpts = {}) =>
      world({
        tasks: [
          task(1, {
            taskType: 'full_test',
            referenceId: TEST,
            status: 'completed',
          }),
        ],
        next: null,
        title: 'Làm bài chẩn đoán',
        ...over,
      });

    it('UTCID22: xong lộ trình chẩn đoán → lộ trình completed, gọi ai-svc lập lộ trình thật (C5)', async () => {
      const w = diagnostic();
      const res = await w.service.recordProgress({
        userId: USER,
        scope: 'full',
        mastery: [],
      });
      await flush();

      expect(res).toEqual({
        ...EMPTY,
        moduleCompleted: true,
        pathCompleted: true,
        replanRequested: true,
      });
      expect(w.aiCalls).toHaveLength(1);
      const { url, init } = w.aiCalls[0];
      expect(url).toMatch(/\/roadmaps\/internal\/replan$/);
      expect(init.method).toBe('POST');
      expect(
        (init.headers as Record<string, string>)['x-internal-secret'],
      ).toBe('test-internal-secret');
      expect(JSON.parse(init.body as string)).toEqual({
        user_id: USER,
        goal_id: GOAL,
        reason: 'module_completed',
        reason_detail: 'Làm bài chẩn đoán',
        goal: {
          target_score: 650,
          target_date: '2026-12-20',
          daily_minutes: 30,
        },
      });
    });

    it('UTCID23: lộ trình chẩn đoán không có mục tiêu điểm → không gọi ai-svc, replanRequested = false', async () => {
      const w = diagnostic({ targetScore: null });
      const res = await w.service.recordProgress({
        userId: USER,
        scope: 'full',
        mastery: [],
      });
      await flush();

      expect(w.path.status).toBe('completed');
      expect(w.aiCalls).toHaveLength(0);
      // DEF-F14-01 (đã sửa): trước đây vẫn trả replanRequested = true dù requestReplan() bỏ qua vì thiếu target_score
      expect(res).toEqual({
        ...EMPTY,
        moduleCompleted: true,
        pathCompleted: true,
        replanRequested: false,
      });
    });

    it('UTCID24: ai-svc trả 503 → thử lại 1 lần sau 5 giây', async () => {
      jest.useFakeTimers();
      const w = diagnostic({ ai: [503, 202] });
      await w.service.recordProgress({
        userId: USER,
        scope: 'full',
        mastery: [],
      });
      await jest.advanceTimersByTimeAsync(0);
      expect(w.aiCalls).toHaveLength(1);

      await jest.advanceTimersByTimeAsync(4999);
      expect(w.aiCalls).toHaveLength(1);
      await jest.advanceTimersByTimeAsync(1);
      expect(w.aiCalls).toHaveLength(2);
      await jest.advanceTimersByTimeAsync(10000);
      expect(w.aiCalls).toHaveLength(2);
    });

    it('UTCID25: ai-svc trả 400 → không thử lại', async () => {
      jest.useFakeTimers();
      const w = diagnostic({ ai: [400] });
      await w.service.recordProgress({
        userId: USER,
        scope: 'full',
        mastery: [],
      });
      await jest.advanceTimersByTimeAsync(10000);
      expect(w.aiCalls).toHaveLength(1);
    });

    it('UTCID26: request khác vừa đóng chặng → không đóng lần 2, không mở chặng kế', async () => {
      const w = world({ tasks: doneExcept(stdTasks()), closedElsewhere: true });
      const res = await w.service.recordProgress({
        userId: USER,
        scope: 'full',
        mastery: [],
      });

      expect(res).toEqual(EMPTY);
      expect(w.updates).toEqual([
        ['module', { id: M1, status: 'in_progress' }, { status: 'completed' }],
      ]);
    });
  });

  describe('recordDictationProgress(): C4b – tiến độ nghe chép', () => {
    it('UTCID27: đã nghe chép 7/12 câu → task đang làm, ghi tiến độ 7, ghi thời điểm bắt đầu', async () => {
      const w = world();
      const res = await w.service.recordDictationProgress({
        userId: USER,
        tests: [{ testId: TEST, partId: 3, done: 7, sentences: 47 }],
      });
      expect(res).toEqual(EMPTY);
      expect(w.t(6)).toMatchObject({ status: 'in_progress', scoreAchieved: 7 });
      expect(w.t(6).startedAt).toBeInstanceOf(Date);
      expect(w.saved.map((s) => s.id)).toEqual([tid(6)]);
    });

    it('UTCID28: đủ mốc 12 câu, là task cuối của chặng → task xong, đóng chặng 1, mở chặng 2', async () => {
      const w = world({ tasks: doneExcept(stdTasks(), 6) });
      const res = await w.service.recordDictationProgress({
        userId: USER,
        tests: [{ testId: TEST, partId: 3, done: 12 }],
      });
      expect(res).toEqual({
        ...EMPTY,
        completedTaskIds: [tid(6)],
        moduleCompleted: true,
      });
      expect(w.t(6)).toMatchObject({ status: 'completed', scoreAchieved: 12 });
      w.openedNext();
    });

    it('UTCID29: báo Part 4 của đề (task là Part 3) → không lưu, không xét đóng chặng', async () => {
      const w = world();
      const res = await w.service.recordDictationProgress({
        userId: USER,
        tests: [{ testId: TEST, partId: 4, done: 12 }],
      });
      expect(res).toEqual(EMPTY);
      expect(w.taskRepo.save).not.toHaveBeenCalled();
      expect(w.dataSource.transaction).not.toHaveBeenCalled();
    });

    it('UTCID30: tests không phải mảng → kết quả rỗng, không đọc lộ trình', async () => {
      const w = world();
      const res = await w.service.recordDictationProgress({
        userId: USER,
        tests: null as unknown as [],
      });
      expect(res).toEqual(EMPTY);
      expect(w.pathRepo.findOne).not.toHaveBeenCalled();
    });

    it('UTCID31: done không phải số → bỏ qua', async () => {
      const w = world();
      await w.service.recordDictationProgress({
        userId: USER,
        tests: [{ testId: TEST, partId: 3, done: 'x' as unknown as number }],
      });
      expect(w.t(6)).toMatchObject({ status: 'pending', scoreAchieved: null });
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('completeTaskManually(): C7 – học viên tự đánh dấu', () => {
    it('UTCID32: đánh dấu xong task ôn từ vựng → task xong, chặng chưa đóng', async () => {
      const w = world();
      const res = await w.service.completeTaskManually(USER, tid(7));
      expect(res).toBe(w.t(7));
      expect(w.t(7).status).toBe('completed');
      expect(w.t(7).completedAt).toBeInstanceOf(Date);
      expect(w.saved.map((s) => s.id)).toEqual([tid(7)]);
      expect(w.dataSource.transaction).not.toHaveBeenCalled();
    });

    it('UTCID33: đánh dấu xong bài học là task cuối của chặng → đóng chặng 1, mở chặng 2', async () => {
      const w = world({ tasks: doneExcept(stdTasks(), 8) });
      await w.service.completeTaskManually(USER, tid(8));
      expect(w.t(8).status).toBe('completed');
      w.openedNext();
      expect(w.modules[0].status).toBe('completed');
    });

    it('UTCID34: task đã xong → trả task như cũ, không lưu lại', async () => {
      const tasks = stdTasks();
      const doneAt = new Date('2026-10-01T00:00:00Z');
      Object.assign(tasks[6], { status: 'completed', completedAt: doneAt });
      const w = world({ tasks });
      const res = await w.service.completeTaskManually(USER, tid(7));
      expect(res).toMatchObject({ status: 'completed', completedAt: doneAt });
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID35: taskId không phải UUID → 404, không đọc lộ trình', async () => {
      const w = world();
      const e = await rejection(w.service.completeTaskManually(USER, 'abc'));
      expect(e).toBeInstanceOf(NotFoundException);
      expect((e as Error).message).toBe(
        'Không tìm thấy task trong lộ trình hiện tại',
      );
      expect(w.pathRepo.findOne).not.toHaveBeenCalled();
    });

    it('UTCID36: task không thuộc lộ trình active → 404', async () => {
      const w = world();
      const e = await rejection(w.service.completeTaskManually(USER, tid(99)));
      expect(e).toBeInstanceOf(NotFoundException);
      expect((e as Error).message).toBe(
        'Không tìm thấy task trong lộ trình hiện tại',
      );
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID37: task luyện mục tiêu → 422, không đổi trạng thái', async () => {
      const w = world();
      const e = await rejection(w.service.completeTaskManually(USER, tid(1)));
      expect(e).toBeInstanceOf(UnprocessableEntityException);
      expect((e as Error).message).toBe(
        'Task luyện mục tiêu chỉ hoàn thành khi mastery đạt mục tiêu',
      );
      expect(w.t(1).status).toBe('pending');
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID38: task nghe chép → 422, không đổi trạng thái', async () => {
      const w = world();
      const e = await rejection(w.service.completeTaskManually(USER, tid(6)));
      expect(e).toBeInstanceOf(UnprocessableEntityException);
      expect((e as Error).message).toBe(
        'Task nghe chép tự hoàn thành khi nghe chép đủ số câu',
      );
      expect(w.t(6).status).toBe('pending');
      expect(w.taskRepo.save).not.toHaveBeenCalled();
    });

    it('UTCID39: task thuộc chặng còn khóa → đánh dấu xong, không xét đóng chặng', async () => {
      const w = world();
      await w.service.completeTaskManually(USER, tid(9));
      expect(w.t(9).status).toBe('completed');
      expect(w.saved.map((s) => s.id)).toEqual([tid(9)]);
      expect(w.dataSource.transaction).not.toHaveBeenCalled();
    });
  });
});
