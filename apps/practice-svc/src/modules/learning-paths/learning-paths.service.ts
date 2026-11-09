import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  FindOptionsWhere,
  Repository,
} from 'typeorm';
import { LearningPath } from './entities/learning-path.entity';
import { LearningPathModule as LPModule } from './entities/learning-path-module.entity';
import { LearningPathTask } from './entities/learning-path-task.entity';

/**
 * Lộ trình thích ứng — hợp đồng docs/api-contracts/adaptive-path.md (C3, C4, C5, C7, C8).
 * Thuật toán chọn nội dung nằm ở ai-svc; service này lưu lộ trình, đánh dấu task theo
 * mastery (C4) / người học tự đánh dấu (C7), mở chặng kế khi xong chặng và đóng lộ trình khi
 * xong chặng cuối. Chỉ lộ trình chẩn đoán mới tự gọi ai-svc lập lộ trình tiếp (C5).
 */

const TASK_TYPES = [
  'lesson',
  'mini_test',
  'full_test',
  'vocab_practice',
  'targeted_practice',
  // Nghe chép trong chặng nghe: reference_id = đề, dimension = Part 1–4, n_questions = mốc số câu nghe chép
  // (tổng tiến độ của Part trong đề, đã cộng sẵn số câu làm trước đó). content-svc báo tiến độ (C4b).
  'dictation',
];
// listening_format: dạng câu Listening (Part 1–4, Part 3 + 4 dùng chung dạng câu; analytics-v2.md §10)
const DIMENSION_TYPES = ['part', 'grammar_topic', 'listening_format'];
const DIFFICULTIES = ['easy', 'medium', 'hard'];
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// C4: chỉ tính lượt khi luyện đúng chiều (scope targeted) với ít nhất min(5, số câu của task)
// câu thuộc chiều đó (ngân hàng có chủ đề chỉ 3 câu, task khi đó có nQuestions = 3);
// đủ 3 lượt chưa đạt mục tiêu thì vẫn đóng task để chặng không kẹt.
const MIN_ANSWERS_PER_ATTEMPT = 5;
const MAX_ATTEMPTS_PER_TASK = 3;
// C5: gọi ai-svc lỗi (mạng / 5xx) thì thử lại 1 lần sau khoảng này.
const C5_RETRY_DELAY_MS = 5000;

export interface MasteryProgress {
  dimensionType: string;
  dimensionId: number;
  masteryPct: number;
  nAnswers: number;
}

export interface ProgressPayload {
  userId: string;
  attemptId?: string;
  scope?: string;
  mastery?: MasteryProgress[];
}

export interface ProgressResult {
  completedTaskIds: string[];
  moduleCompleted: boolean;
  pathCompleted: boolean;
  replanRequested: boolean;
}

export interface DictationProgressPayload {
  userId: string;
  /** Mỗi đề × Part chứa bài vừa nghe chép: số câu học viên đã làm (mọi lúc) / tổng số câu */
  tests: { testId: string; partId: number; done: number; sentences?: number }[];
}

/** Kết quả đóng chặng: chưa đóng / mở chặng kế / xong chặng cuối (lộ trình completed). */
type ModuleAdvance = 'none' | 'next_module' | 'path_completed';

@Injectable()
export class LearningPathsService {
  private readonly logger = new Logger(LearningPathsService.name);

  constructor(
    @InjectRepository(LearningPath)
    private readonly pathRepo: Repository<LearningPath>,
    @InjectRepository(LPModule)
    private readonly moduleRepo: Repository<LPModule>,
    @InjectRepository(LearningPathTask)
    private readonly taskRepo: Repository<LearningPathTask>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  // ───────────────────────── C3: tạo lộ trình (ai-svc gọi) ─────────────────────────

  async createPathFromJson(payload: any) {
    this.validatePathPayload(payload);
    const meta = payload.plan_meta ?? {};
    const replaceActive = payload.replace_active !== false;

    const pathId = await this.dataSource.transaction(async (manager) => {
      if (replaceActive) {
        // Lộ trình cũ chuyển abandoned TRƯỚC khi tạo mới: mỗi user chỉ có 1 lộ trình active.
        await manager.update(
          LearningPath,
          { userId: payload.userId, status: 'active' },
          { status: 'abandoned', endDate: new Date() },
        );
      }

      const savedPath = await manager.save(
        manager.create(LearningPath, {
          userId: payload.userId,
          goalId: payload.goalId,
          status: 'active',
          startDate: new Date(),
          aiModelVersion: payload.ai_model_version,
          planReason: payload.plan_reason ?? null,
          targetScore: this.toIntOrNull(meta.target_score),
          targetDate: meta.target_date ?? null,
          dailyMinutes: this.toIntOrNull(meta.daily_minutes),
        }),
      );

      let moduleOrder = 1;
      for (const m of payload.modules) {
        const isFirst = moduleOrder === 1;
        const savedModule = await manager.save(
          manager.create(LPModule, {
            pathId: savedPath.id,
            orderIndex: moduleOrder++,
            title: m.title,
            description: m.description,
            focusTags: m.focus_tags ?? [],
            status: isFirst ? 'in_progress' : 'locked', // chỉ mở chặng đầu
          }),
        );

        let taskOrder = 1;
        for (const t of m.tasks) {
          const targeted = t.task_type === 'targeted_practice';
          const hasDim = targeted || t.task_type === 'dictation';
          await manager.save(
            manager.create(LearningPathTask, {
              moduleId: savedModule.id,
              orderIndex: taskOrder++,
              taskType: t.task_type,
              referenceId: t.reference_id ?? null,
              estimatedDurationMinutes: t.estimated_duration_minutes,
              dimensionType: hasDim ? t.dimension_type : null,
              dimensionId: hasDim ? Number(t.dimension_id) : null,
              dimensionName: hasDim ? t.dimension_name : null,
              difficulty: targeted ? t.difficulty : null,
              nQuestions: hasDim ? Number(t.n_questions) : null,
              baselineMasteryPct: targeted
                ? Number(t.baseline_mastery_pct)
                : null,
              targetMasteryPct: targeted ? Number(t.target_mastery_pct) : null,
            }),
          );
        }
      }
      return savedPath.id;
    });

    this.logger.log(
      `Tạo lộ trình ${pathId} cho user ${payload.userId} (${payload.plan_reason ?? 'không có lý do'})`,
    );
    return this.findPathWithTasks({ id: pathId });
  }

  private validatePathPayload(payload: any) {
    const fail = (msg: string) => {
      throw new BadRequestException(msg);
    };
    if (!payload || typeof payload !== 'object') fail('Body rỗng');
    if (!UUID_RE.test(payload.userId ?? '')) fail('userId phải là uuid');
    if (!UUID_RE.test(payload.goalId ?? '')) fail('goalId phải là uuid');
    if (!Array.isArray(payload.modules) || payload.modules.length === 0) {
      fail('modules phải là mảng không rỗng');
    }
    payload.modules.forEach((m: any, i: number) => {
      const where = `modules[${i}]`;
      if (!m?.title) fail(`${where}.title bắt buộc`);
      if (!Array.isArray(m.tasks) || m.tasks.length === 0) {
        fail(`${where}.tasks phải là mảng không rỗng`);
      }
      m.tasks.forEach((t: any, j: number) => {
        const tw = `${where}.tasks[${j}]`;
        if (!TASK_TYPES.includes(t?.task_type)) {
          fail(`${tw}.task_type phải thuộc ${TASK_TYPES.join(' | ')}`);
        }
        if (t.task_type !== 'targeted_practice') {
          if (!UUID_RE.test(t.reference_id ?? '')) {
            fail(`${tw}.reference_id (uuid) bắt buộc với ${t.task_type}`);
          }
          if (t.task_type === 'dictation') {
            if (
              t.dimension_type !== 'part' ||
              ![1, 2, 3, 4].includes(t.dimension_id)
            ) {
              fail(
                `${tw}: dictation cần dimension_type = part, dimension_id 1–4`,
              );
            }
            if (!t.dimension_name) fail(`${tw}.dimension_name bắt buộc`);
            if (!Number.isInteger(t.n_questions) || t.n_questions <= 0) {
              fail(`${tw}.n_questions (mốc số câu nghe chép) bắt buộc`);
            }
          }
          return;
        }
        if (!DIMENSION_TYPES.includes(t.dimension_type)) {
          fail(`${tw}.dimension_type phải là ${DIMENSION_TYPES.join(' | ')}`);
        }
        if (!Number.isInteger(t.dimension_id)) {
          fail(`${tw}.dimension_id (số nguyên) bắt buộc`);
        }
        if (!t.dimension_name) fail(`${tw}.dimension_name bắt buộc`);
        if (!DIFFICULTIES.includes(t.difficulty)) {
          fail(`${tw}.difficulty phải là easy | medium | hard`);
        }
        if (!Number.isInteger(t.n_questions) || t.n_questions <= 0) {
          fail(`${tw}.n_questions (số nguyên dương) bắt buộc`);
        }
        for (const k of ['baseline_mastery_pct', 'target_mastery_pct']) {
          const v = t[k];
          if (typeof v !== 'number' || v < 0 || v > 100) {
            fail(`${tw}.${k} (0–100) bắt buộc`);
          }
        }
      });
    });
  }

  private toIntOrNull(v: unknown): number | null {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n) : null;
  }

  // ───────────────────────── C8: lộ trình hiện tại ─────────────────────────

  async getCurrentPath(userId: string) {
    return this.findPathWithTasks({ userId, status: 'active' });
  }

  /**
   * C8 cho người học: lộ trình `active`; không có thì lộ trình `completed` gần nhất, để Journey
   * hiện "Hoàn thành lộ trình" và nút lập lộ trình tiếp theo thay vì màn trống.
   */
  async getPathForLearner(userId: string) {
    return (
      (await this.getCurrentPath(userId)) ??
      this.findPathWithTasks({ userId, status: 'completed' })
    );
  }

  private findPathWithTasks(where: FindOptionsWhere<LearningPath>) {
    return this.pathRepo.findOne({
      where,
      relations: {
        modules: {
          tasks: true,
        },
      },
      order: {
        createdAt: 'DESC',
        modules: {
          orderIndex: 'ASC',
          tasks: {
            orderIndex: 'ASC',
          },
        },
      },
    });
  }

  // ─────────── Nộp bài full/mini test: đánh dấu task có reference_id ───────────

  /**
   * Chạy ngay lúc nộp bài (trước khi analytics cập nhật mastery), nên CHỈ đánh dấu task
   * có reference_id trùng testId. Việc đóng chặng + lập lại lộ trình để C4 làm (analytics
   * gọi sau khi đã commit mastery), để lộ trình mới được lập từ năng lực đã tính bài này.
   */
  async processAttemptSubmitted(userId: string, testId: string, score: number) {
    const currentPath = await this.getCurrentPath(userId);
    if (!currentPath) return false;

    const inProgressModule = currentPath.modules.find(
      (m) => m.status === 'in_progress',
    );
    if (!inProgressModule) return false;

    // Chỉ task làm đề (mini / full test): task dictation cũng trỏ tới một đề nhưng xong theo số câu nghe chép (C4b)
    const targetTask = inProgressModule.tasks.find(
      (t) =>
        t.status !== 'completed' &&
        (t.taskType === 'mini_test' || t.taskType === 'full_test') &&
        t.referenceId === testId,
    );
    if (!targetTask) return false;

    targetTask.status = 'completed';
    targetTask.completedAt = new Date();
    targetTask.scoreAchieved = score;
    await this.taskRepo.save(targetTask);
    return true;
  }

  // ───────────────────────── C4: tiến độ theo mastery (analytics gọi) ─────────────────────────

  async recordProgress(payload: ProgressPayload): Promise<ProgressResult> {
    const result: ProgressResult = {
      completedTaskIds: [],
      moduleCompleted: false,
      pathCompleted: false,
      replanRequested: false,
    };
    if (!payload?.userId) return result;

    const path = await this.getCurrentPath(payload.userId);
    const module = path?.modules.find((m) => m.status === 'in_progress');
    if (!path || !module) return result;

    const now = new Date();
    const countsAsAttempt = payload.scope === 'targeted';

    for (const m of payload.mastery ?? []) {
      const pct = Number(m.masteryPct);
      if (!Number.isFinite(pct)) continue;
      // Mỗi bài chỉ xét task ĐANG làm của chiều này (task chưa xong có orderIndex nhỏ nhất;
      // module.tasks đã sắp theo orderIndex). Nhờ vậy 1 bài điểm cao không đóng luôn mọi task
      // cùng chiều (mục tiêu tăng dần) — chặng 3 task cần ít nhất 3 bài.
      const current = module.tasks.find(
        (t) =>
          t.taskType === 'targeted_practice' &&
          t.status !== 'completed' &&
          t.dimensionType === m.dimensionType &&
          t.dimensionId === Number(m.dimensionId),
      );
      if (!current) continue;

      const complete = () => {
        current.status = 'completed';
        current.scoreAchieved = Math.round(pct * 100) / 100;
        current.completedAt = now;
        result.completedTaskIds.push(current.id);
      };

      if (pct >= (current.targetMasteryPct ?? 0)) {
        // Đạt mục tiêu (bất kể scope).
        complete();
      } else if (
        countsAsAttempt &&
        Number(m.nAnswers) >= this.minAnswersForAttempt(current)
      ) {
        current.attemptsCount = (current.attemptsCount ?? 0) + 1;
        if (current.attemptsCount >= MAX_ATTEMPTS_PER_TASK) complete();
      } else {
        continue;
      }
      await this.taskRepo.save(current);
    }

    // Kiểm tra đóng chặng kể cả khi bài này không đổi task nào: task full/mini test đã
    // được processAttemptSubmitted đánh dấu lúc nộp, tới đây mastery mới sẵn sàng để lập lại.
    const advance = await this.advanceIfModuleDone(path, module);
    result.moduleCompleted = advance !== 'none';
    result.pathCompleted = advance === 'path_completed';
    // Cùng điều kiện với requestReplan(): thiếu target_score thì không gửi yêu cầu lập lại (DEF-F14-01)
    result.replanRequested =
      result.pathCompleted && this.isDiagnosticPath(path) && !!path.targetScore;

    if (result.completedTaskIds.length || result.moduleCompleted) {
      this.logger.log(
        `C4 attempt ${payload.attemptId} (${payload.scope}): task xong ${result.completedTaskIds.length}, đóng chặng: ${advance}`,
      );
    }
    return result;
  }

  /**
   * Số câu thuộc chiều cần có trong 1 bài để tính là 1 lượt luyện. Dạng câu Nghe: bài luyện Part 3/4 lấy trọn nhóm
   * hội thoại có câu đúng dạng, mỗi nhóm thường chỉ 1–2 câu đúng dạng → chỉ cần 1 câu (bài vốn dựng cho dạng này;
   * bài Part 1/2 thì mọi câu đều đúng dạng).
   */
  private minAnswersForAttempt(task: LearningPathTask) {
    if (task.dimensionType === 'listening_format') return 1;
    return Math.min(
      MIN_ANSWERS_PER_ATTEMPT,
      task.nQuestions ?? MIN_ANSWERS_PER_ATTEMPT,
    );
  }

  // ───────────────────────── C4b: tiến độ nghe chép (content-svc gọi) ─────────────────────────

  /**
   * content-svc báo sau mỗi câu nghe chép: số câu đã làm của học viên trong từng đề × Part chứa bài vừa làm.
   * Task `dictation` đang mở (chặng in_progress) trùng đề + Part: ghi tiến độ vào score_achieved, đủ mốc
   * n_questions thì xong, rồi xét đóng chặng như C4.
   */
  async recordDictationProgress(
    payload: DictationProgressPayload,
  ): Promise<ProgressResult> {
    const result: ProgressResult = {
      completedTaskIds: [],
      moduleCompleted: false,
      pathCompleted: false,
      replanRequested: false,
    };
    if (!payload?.userId || !Array.isArray(payload.tests)) return result;
    const path = await this.getCurrentPath(payload.userId);
    const module = path?.modules.find((m) => m.status === 'in_progress');
    if (!path || !module) return result;

    let changed = false;
    for (const p of payload.tests) {
      const task = module.tasks.find(
        (t) =>
          t.taskType === 'dictation' &&
          t.status !== 'completed' &&
          t.referenceId === p.testId &&
          t.dimensionId === Number(p.partId),
      );
      const done = Number(p.done);
      if (!task || !Number.isFinite(done)) continue;
      task.scoreAchieved = done;
      task.startedAt ??= new Date();
      if (done >= (task.nQuestions ?? 0)) {
        task.status = 'completed';
        task.completedAt = new Date();
        result.completedTaskIds.push(task.id);
      } else {
        task.status = 'in_progress';
      }
      await this.taskRepo.save(task);
      changed = true;
    }
    if (!changed) return result;

    const advance = await this.advanceIfModuleDone(path, module);
    result.moduleCompleted = advance !== 'none';
    result.pathCompleted = advance === 'path_completed';
    if (result.completedTaskIds.length) {
      this.logger.log(
        `C4b nghe chép user ${payload.userId}: task xong ${result.completedTaskIds.length}, đóng chặng: ${advance}`,
      );
    }
    return result;
  }

  // ───────────────────────── C7: người học tự đánh dấu task ─────────────────────────

  async completeTaskManually(userId: string, taskId: string) {
    if (!UUID_RE.test(taskId ?? '')) {
      throw new NotFoundException(
        'Không tìm thấy task trong lộ trình hiện tại',
      );
    }
    const path = await this.getCurrentPath(userId);
    const module = path?.modules.find((m) =>
      m.tasks.some((t) => t.id === taskId),
    );
    const task = module?.tasks.find((t) => t.id === taskId);
    if (!path || !module || !task) {
      throw new NotFoundException(
        'Không tìm thấy task trong lộ trình hiện tại',
      );
    }
    if (task.taskType === 'targeted_practice') {
      throw new UnprocessableEntityException(
        'Task luyện mục tiêu chỉ hoàn thành khi mastery đạt mục tiêu',
      );
    }
    if (task.taskType === 'dictation') {
      throw new UnprocessableEntityException(
        'Task nghe chép tự hoàn thành khi nghe chép đủ số câu',
      );
    }

    if (task.status !== 'completed') {
      task.status = 'completed';
      task.completedAt = new Date();
      await this.taskRepo.save(task);
      if (module.status === 'in_progress') {
        await this.advanceIfModuleDone(path, module);
      }
    }
    return task;
  }

  // ───────────────────────── Đóng chặng / lộ trình (C5 chỉ sau chẩn đoán) ─────────────────────────

  /**
   * Mọi task của chặng xong → chặng completed, mở chặng kế; hết chặng thì lộ trình completed.
   * KHÔNG lập lại lộ trình khi xong chặng (trước đây lập lại làm các chặng sau không bao giờ tới
   * và lộ trình không bao giờ xong). Riêng lộ trình chẩn đoán xong thì gọi C5 để dựng lộ trình
   * thật từ kết quả bài chẩn đoán. Lộ trình thường xong thì người học chủ động lập tiếp (C6).
   */
  private async advanceIfModuleDone(
    path: LearningPath,
    module: LPModule,
  ): Promise<ModuleAdvance> {
    if (!module.tasks.every((t) => t.status === 'completed')) return 'none';

    // Đổi trạng thái có điều kiện: 2 request đồng thời (C4 + C7) không cùng đóng chặng 2 lần.
    const advance = await this.dataSource.transaction(
      async (manager: EntityManager): Promise<ModuleAdvance> => {
        const res = await manager.update(
          LPModule,
          { id: module.id, status: 'in_progress' },
          { status: 'completed' },
        );
        if (!res.affected) return 'none';

        const nextModule = path.modules.find(
          (m) => m.orderIndex === module.orderIndex + 1,
        );
        if (nextModule) {
          await manager.update(
            LPModule,
            { id: nextModule.id },
            { status: 'in_progress' },
          );
          await manager.update(
            LearningPathTask,
            { moduleId: nextModule.id, isLocked: true },
            { isLocked: false },
          );
          return 'next_module';
        }
        await manager.update(
          LearningPath,
          { id: path.id },
          { status: 'completed', endDate: new Date() },
        );
        return 'path_completed';
      },
    );
    if (advance === 'none') return advance;

    module.status = 'completed';
    if (advance === 'path_completed') {
      path.status = 'completed';
      this.logger.log(`Lộ trình ${path.id} của user ${path.userId} hoàn thành`);
      if (this.isDiagnosticPath(path)) this.requestReplan(path, module);
    }
    return advance;
  }

  /** Lộ trình chẩn đoán (người mới): chỉ có bài kiểm tra, chưa có task luyện mục tiêu nào. */
  private isDiagnosticPath(path: LearningPath) {
    return !path.modules.some((m) =>
      m.tasks.some((t) => t.taskType === 'targeted_practice'),
    );
  }

  private requestReplan(path: LearningPath, module: LPModule) {
    if (!path.targetScore) {
      this.logger.warn(
        `Lộ trình ${path.id} không có target_score (plan_meta), bỏ qua lập lại lộ trình`,
      );
      return;
    }
    const detail =
      module.tasks.find((t) => t.dimensionName)?.dimensionName ?? module.title;
    const body = {
      user_id: path.userId,
      goal_id: path.goalId,
      reason: 'module_completed',
      reason_detail: detail,
      goal: {
        target_score: path.targetScore,
        target_date: path.targetDate,
        daily_minutes: path.dailyMinutes,
      },
    };
    const url = `${process.env.AI_SVC_URL ?? 'http://ai-svc:8000'}/roadmaps/internal/replan`;

    // Fire-and-forget: ai-svc trả 202 rồi tự chạy nền; lỗi chỉ log, lộ trình cũ vẫn dùng được.
    const send = () =>
      fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-secret':
            process.env.INTERNAL_SECRET ?? 'lexgo-internal-secret-2026',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });

    // Lỗi mạng / 5xx (vd. ai-svc đang khởi động lại) → thử lại 1 lần sau 5 giây. 4xx thì không.
    const attempt = async (retriesLeft: number) => {
      let failure: string;
      try {
        const res = await send();
        if (res.ok) {
          this.logger.log(
            `C5 replan cho user ${path.userId} (xong chặng "${detail}")`,
          );
          return;
        }
        failure = `HTTP ${res.status}`;
        if (res.status < 500) retriesLeft = 0;
      } catch (err) {
        failure = `lỗi: ${err}`;
      }
      if (retriesLeft > 0) {
        this.logger.warn(
          `C5 replan cho user ${path.userId} ${failure}, thử lại sau ${C5_RETRY_DELAY_MS / 1000}s`,
        );
        setTimeout(() => void attempt(retriesLeft - 1), C5_RETRY_DELAY_MS);
      } else {
        this.logger.error(`C5 replan cho user ${path.userId} ${failure}`);
      }
    };
    void attempt(1);
  }

  // ───────────────────────── Luồng cũ ─────────────────────────

  async generateReviewTest(
    userId: string,
    payload: { topicId?: number; partId?: number; type: 'grammar' | 'part' },
  ) {
    // Determine payload for ai-svc
    const aiPayload = {
      exam_id: 1, // Default TOEIC
      part_id: payload.partId || 5, // Default Part 5 for grammar if not specified
      part_code: `P${payload.partId || 5}`,
      count: 10,
      difficulty: 'medium',
      grammar_topic_ids:
        payload.type === 'grammar' && payload.topicId ? [payload.topicId] : [],
      vocab_topic_ids: [],
      question_format_ids: [],
      requested_by: userId,
    };

    try {
      const response = await fetch('http://ai-svc:8000/generate/question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(aiPayload),
      });

      if (!response.ok) {
        throw new Error(
          `Failed to generate review test: ${response.statusText}`,
        );
      }

      const data = await response.json();
      return {
        success: true,
        job_id: data.job_id,
      };
    } catch (err) {
      console.error('Error generating review test:', err);
      throw err;
    }
  }
}
