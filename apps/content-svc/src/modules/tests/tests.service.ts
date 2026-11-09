import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Test } from './entities/test.entity';
import { TestQuestion } from './entities/test-question.entity';
import { Question } from '../questions/entities/question.entity';
import { Choice } from '../questions/entities/choice.entity';
import { Exam } from '../taxonomy/entities/exam.entity';
import { TestPassage } from './entities/test-passage.entity';
import { CreateTestDto } from './dto/create-test.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import { TestFilterDto } from './dto/test-filter.dto';
import { ReorderQuestionsDto } from './dto/reorder-questions.dto';
import { GenerateTargetedDto } from './dto/generate-targeted.dto';
import { paginate } from '../../common/dto/pagination.dto';
import { defaultDuration, inferSkill } from './test-rules';
import {
  checkTest,
  PART_CODES,
  targetsFor,
  type Blueprint,
  type PartCode,
} from './test-blueprint';
import { pickPart7, pickSimple, type Candidate } from './test-autofill';
import {
  inMeasurementSql,
  measurementTestSql,
  isMeasurementTest,
  poolConflictMessage,
  practicePoolSql,
  requiredPool,
  type QuestionPool,
} from './question-pool';
import { pickTargeted, type TargetedCandidate } from './targeted-pick';
import { examCoverage, type CoverageUnit } from './exam-coverage';
import { testShortage } from './test-shortage';
import { MULTI_SPEAKER_MIN, P34_FORMATS } from '../questions/listening-formats';

@Injectable()
export class TestsService {
  constructor(
    @InjectRepository(Test)
    private readonly testRepo: Repository<Test>,
    @InjectRepository(TestQuestion)
    private readonly testQuestionRepo: Repository<TestQuestion>,
    @InjectRepository(TestPassage)
    private readonly testPassageRepo: Repository<TestPassage>,
    @InjectRepository(Question)
    private readonly questionRepo: Repository<Question>,
    @InjectRepository(Choice)
    private readonly choiceRepo: Repository<Choice>,
    @InjectRepository(Exam)
    private readonly examRepo: Repository<Exam>,
  ) {}

  // ──────────────────────────────────────────────
  // CREATE
  // ──────────────────────────────────────────────

  async create(dto: CreateTestDto, userId: string) {
    // Validate exam tồn tại
    const exam = await this.examRepo.findOne({ where: { id: dto.examId } });
    if (!exam) throw new NotFoundException(`Exam ${dto.examId} not found`);

    // Validate câu hỏi (nếu có)
    let questions: Question[] = [];
    if (dto.questionIds && dto.questionIds.length > 0) {
      questions = await this.questionRepo.find({
        where: { id: In(dto.questionIds) },
        relations: { part: true },
      });
      // Giữ đúng thứ tự admin gửi lên (find không đảm bảo thứ tự)
      const pos = new Map(dto.questionIds.map((qid, i) => [qid, i]));
      questions.sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);
      if (questions.length !== dto.questionIds.length) {
        throw new BadRequestException(
          'Một hoặc nhiều Question ID không tồn tại',
        );
      }
      await this._assertPoolAllowed(
        {
          type: dto.type,
          skill: inferSkill(questions),
          blueprint: dto.blueprint,
        },
        dto.questionIds,
      );
    }

    // Tạo đề thi ở trạng thái draft
    const test = this.testRepo.create({
      title: dto.title,
      examId: dto.examId,
      type: dto.type,
      // skill luôn suy ra từ Part của các câu, không nhận từ client
      skill: inferSkill(questions) ?? undefined,
      durationMinutes:
        dto.durationMinutes ?? defaultDuration(dto.type, questions),
      difficulty: dto.difficulty || 'medium',
      blueprint: dto.type === 'full_test' ? null : (dto.blueprint ?? null),
      totalQuestions: 0,
      status: 'draft',
      createdBy: userId,
    });
    const savedTest = await this.testRepo.save(test);

    // Gắn câu hỏi ban đầu (nếu có)
    if (questions.length > 0) {
      const pivots = questions.map((q, idx) =>
        this.testQuestionRepo.create({
          testId: savedTest.id,
          questionId: q.id,
          orderNo: idx + 1,
        }),
      );
      await this.testQuestionRepo.save(pivots);
      savedTest.totalQuestions = questions.length;
      await this.testRepo.save(savedTest);
    }

    return this._findOneRaw(savedTest.id);
  }

  /**
   * Tạo bài thi từ danh sách câu hỏi có sẵn (thường là AI sinh ra)
   */
  async generateFromQuestions(questionIds: string[], userId: string) {
    if (!questionIds || questionIds.length === 0) {
      throw new BadRequestException('Danh sách câu hỏi trống');
    }

    // Đề sinh riêng cho học viên là đề luyện → chỉ giữ câu thuộc kho luyện (question-pool.ts)
    const allowed: { id: string }[] = await this.testRepo.manager.query(
      `SELECT q.id FROM content_svc.questions q
       WHERE q.id = ANY($1) AND q.pool = 'practice'`,
      [questionIds],
    );
    const questions = await this.questionRepo.find({
      where: { id: In(allowed.map((r) => r.id)) },
      relations: { part: true },
    });

    if (questions.length === 0) {
      throw new BadRequestException('Không tìm thấy câu hỏi nào hợp lệ');
    }
    const pos = new Map(questionIds.map((qid, i) => [qid, i]));
    questions.sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);

    // Lấy một examId mặc định (cần để thỏa mãn schema)
    const exam = await this.examRepo.findOne({ where: {} });

    // Tạo đề thi mới
    const test = this.testRepo.create({
      title: `Lộ trình học AI - ${new Date().toLocaleDateString('vi-VN')}`,
      type: 'mini_test',
      skill: inferSkill(questions) ?? 'mixed',
      examId: exam?.id, // undefined instead of null
      durationMinutes: defaultDuration('mini_test', questions),
      difficulty: 'medium',
      totalQuestions: questions.length,
      status: 'published', // Publish luôn để thi được
      createdBy: userId,
      isAiGenerated: true,
    } as Partial<Test>);

    const savedTest = await this.testRepo.save(test);

    // Gắn câu hỏi vào đề
    const pivots = questions.map((q, idx) =>
      this.testQuestionRepo.create({
        testId: savedTest.id,
        questionId: q.id,
        orderNo: idx + 1,
      }),
    );
    await this.testQuestionRepo.save(pivots);

    return { testId: savedTest.id };
  }

  // ──────────────────────────────────────────────
  // READ — LIST
  // ──────────────────────────────────────────────

  async findAll(filter: TestFilterDto, perms: string[] = []) {
    const { page = 1, limit = 20 } = filter;
    const isPrivileged = this._isPrivileged(perms);

    const qb = this.testRepo.createQueryBuilder('t');

    // Đề sinh riêng cho từng học viên (luyện điểm yếu, lộ trình) không nằm trong danh sách chung
    qb.andWhere('t.is_ai_generated = false');

    if (!isPrivileged) {
      qb.andWhere('t.status = :status', { status: 'published' });
    } else if (filter.status) {
      qb.andWhere('t.status = :status', { status: filter.status });
    }

    if (filter.examId) {
      qb.andWhere('t.examId = :examId', { examId: filter.examId });
    }
    if (filter.type) {
      qb.andWhere('t.type = :type', { type: filter.type });
    }
    if (filter.skill) {
      qb.andWhere('t.skill = :skill', { skill: filter.skill });
    }
    if (filter.search) {
      qb.andWhere('t.title ILIKE :search', { search: `%${filter.search}%` });
    }

    qb.orderBy('t.created_at', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [tests, total] = await qb.getManyAndCount();
    if (tests.length === 0) return paginate(tests, total, page, limit);

    // Số câu thật theo Part của từng đề (dialog bắt đầu làm bài hiện đúng số câu / thời gian)
    const partRows: { test_id: string; part: string; n: number }[] =
      await this.testRepo.manager.query(
        `SELECT tq.test_id, p.code AS part, count(*)::int AS n
         FROM content_svc.test_questions tq
         JOIN content_svc.questions q ON q.id = tq.question_id
         JOIN content_svc.parts p ON p.id = q.part_id
         WHERE tq.test_id = ANY($1)
         GROUP BY tq.test_id, p.code`,
        [tests.map((t) => t.id)],
      );
    const partCounts = new Map<string, Record<string, number>>();
    for (const r of partRows) {
      const m = partCounts.get(r.test_id) ?? {};
      m[r.part] = r.n;
      partCounts.set(r.test_id, m);
    }
    const data = tests.map((t) => ({
      ...t,
      partCounts: partCounts.get(t.id) ?? {},
    }));

    if (!isPrivileged) return paginate(data, total, page, limit);
    const rows: { test_id: string; n: number }[] =
      await this.testRepo.manager.query(
        `SELECT tq.test_id, count(*)::int AS n
         FROM content_svc.test_questions tq
         JOIN content_svc.questions q ON q.id = tq.question_id
         WHERE tq.test_id = ANY($1) AND q.review_status <> 'approved'
         GROUP BY tq.test_id`,
        [data.map((t) => t.id)],
      );
    const pending = new Map(rows.map((r) => [r.test_id, r.n]));
    return paginate(
      data.map((t) => ({ ...t, pendingCount: pending.get(t.id) ?? 0 })),
      total,
      page,
      limit,
    );
  }

  // ──────────────────────────────────────────────
  // READ — ONE (kèm câu hỏi theo thứ tự)
  // ──────────────────────────────────────────────

  async findOne(id: string, perms: string[] = []) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);

    const exam = await this.examRepo.findOne({ where: { id: test.examId } });

    const isPrivileged = this._isPrivileged(perms);
    if (!isPrivileged && test.status !== 'published') {
      throw new NotFoundException(`Test ${id} not found`);
    }

    // Lấy câu hỏi theo thứ tự order_no qua pivot
    const testQuestions = await this.testQuestionRepo.find({
      where: { testId: id },
      relations: {
        question: {
          part: true,
          questionType: true,
          // Loại văn bản / bài nghe để client ghép câu dẫn "Questions X–Y refer to the following …"
          passage: { type: true },
        },
      },
      order: { orderNo: 'ASC' },
    });

    // Lấy tất cả choices của các câu hỏi trong đề bằng TypeORM relations
    const questionIds = testQuestions.map((tq) => tq.questionId);
    const allChoices =
      questionIds.length > 0
        ? await this.choiceRepo.find({
            where: { question: { id: In(questionIds) } },
            relations: { question: true },
          })
        : [];

    const choicesByQuestion = allChoices.reduce<Record<string, Choice[]>>(
      (acc, c) => {
        const qid = c.question?.id;
        if (qid) {
          acc[qid] = acc[qid] ?? [];
          acc[qid].push(c);
        }
        return acc;
      },
      {},
    );

    // Lấy TestPassage để ghi đè audioUrl và thêm introText
    const testPassages = await this.testPassageRepo.find({
      where: { testId: id },
    });
    const tpMap = new Map<string, (typeof testPassages)[0]>();
    for (const tp of testPassages) {
      tpMap.set(tp.passageId.toString(), tp);
    }

    const mappedQuestions = testQuestions.map((tq) => {
      const q = tq.question;
      const choices = choicesByQuestion[q.id] ?? [];

      const qDto: any = isPrivileged
        ? this._toAdminQuestionDto(q, choices)
        : this._toPublicQuestionDto(q, choices);

      if (qDto.passage && tpMap.has(qDto.passage.id)) {
        const tp = tpMap.get(qDto.passage.id)!;
        qDto.passage.audioUrl = tp.audioUrl || qDto.passage.audioUrl;
        qDto.passage.introText = tp.introText;
      }

      return {
        orderNo: tq.orderNo,
        ...qDto,
      };
    });

    return {
      id: test.id,
      examId: test.examId,
      exam: exam,
      title: test.title,
      type: test.type,
      skill: test.skill,
      durationMinutes: test.durationMinutes,
      difficulty: test.difficulty,
      totalQuestions: test.totalQuestions,
      isAiGenerated: test.isAiGenerated,
      status: test.status,
      createdBy: test.createdBy,
      createdAt: test.createdAt,
      questions: mappedQuestions,
    };
  }

  // ──────────────────────────────────────────────
  // UPDATE metadata
  // ──────────────────────────────────────────────

  async update(id: string, dto: UpdateTestDto) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);

    if (dto.examId !== undefined) {
      const exam = await this.examRepo.findOne({ where: { id: dto.examId } });
      if (!exam) throw new NotFoundException(`Exam ${dto.examId} not found`);
      test.examId = dto.examId;
    }

    if (dto.title !== undefined) test.title = dto.title;
    if (dto.type !== undefined) test.type = dto.type;
    if (dto.durationMinutes !== undefined)
      test.durationMinutes = dto.durationMinutes;
    if (dto.difficulty !== undefined) test.difficulty = dto.difficulty;
    if (dto.blueprint !== undefined)
      test.blueprint = test.type === 'full_test' ? null : dto.blueprint;

    await this.testRepo.save(test);
    await this._refreshDerived(id);
    return this._findOneRaw(id);
  }

  // ──────────────────────────────────────────────
  // STATUS
  // ──────────────────────────────────────────────

  /**
   * Chuyển trạng thái đề thi.
   * - draft → published: chỉ khi qua bộ kiểm tra `publishIssues` (khung Part, câu đã duyệt, audio, thời lượng).
   * - published → archived. Không đưa published về draft; muốn đổi câu thì nhân bản đề.
   * - archived → published: mở lại đề đã lưu trữ (vẫn phải qua bộ kiểm tra).
   * Audio dùng nguyên bản gốc, không ghép (docs/pham_vi_admin.md §3.2).
   */
  async changeStatus(
    id: string,
    status: 'draft' | 'published' | 'archived',
    perms: string[] = [],
  ) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);

    if (status === 'published' && !perms.includes('test.publish')) {
      throw new BadRequestException('Không có quyền publish đề thi');
    }
    if (test.status === 'published' && status === 'draft') {
      throw new BadRequestException(
        'Không thể đưa đề thi đã publish về lại bản nháp (draft). Hãy lưu trữ hoặc nhân bản đề.',
      );
    }
    if (status === 'published') {
      const { blocking } = await this.publishCheck(id);
      if (blocking.length > 0) {
        throw new BadRequestException({
          message: 'Đề chưa đủ điều kiện publish.',
          issues: blocking,
        });
      }
    }

    test.status = status;
    return this.testRepo.save(test);
  }

  /**
   * Công bố đề đo đã lưu trữ (docs/phan_tich_sinh_bang_ai.md §7, như ETS phát hành đề cũ): câu của đề không còn
   * nằm trong đề đo nào chưa lưu trữ thì chuyển sang kho luyện (đúng quy tắc exam → practice của question-pool.ts);
   * câu còn trong đề đo khác giữ ở kho đề. Tùy chọn tạo lại thành đề luyện theo Part hoặc Mini một kỹ năng
   * (bản nháp, admin xem rồi publish). Không tạo lại Full test: Full test luôn là đề đo.
   */
  async release(id: string, userId: string, recreate?: 'parts' | 'skills') {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);
    if (!isMeasurementTest(test))
      throw new BadRequestException(
        'Chỉ công bố được đề đo năng lực (Full test, Mini tổng hợp).',
      );
    if (test.status !== 'archived')
      throw new BadRequestException(
        'Lưu trữ đề trước khi công bố: học viên không còn làm đề này để đo năng lực.',
      );

    const m = this.testRepo.manager;
    const rows: {
      id: string;
      part: PartCode;
      passage: string | null;
      pool: QuestionPool;
      kept: boolean;
    }[] = await m.query(
      `SELECT q.id, pt.code AS part, q.passage_id AS passage, q.pool, ${inMeasurementSql('q.id')} AS kept
       FROM content_svc.test_questions tq
       JOIN content_svc.questions q ON q.id = tq.question_id AND q.deleted_at IS NULL
       JOIN content_svc.parts pt ON pt.id = q.part_id
       WHERE tq.test_id = $1 ORDER BY tq.order_no`,
      [id],
    );
    // Nhóm câu đi cùng nhau: một câu của nhóm còn trong đề đo khác thì giữ cả nhóm
    const keptPassages = new Set(
      rows.filter((r) => r.kept && r.passage).map((r) => r.passage),
    );
    const released = rows.filter(
      (r) => !r.kept && !(r.passage && keptPassages.has(r.passage)),
    );
    const toMove = released.filter((r) => r.pool === 'exam').map((r) => r.id);
    if (toMove.length)
      await m.query(
        `UPDATE content_svc.questions SET pool = 'practice' WHERE id = ANY($1)`,
        [toMove],
      );
    const kept = rows.length - released.length;
    const keptIn: { title: string }[] = kept
      ? await m.query(
          `SELECT DISTINCT t.title FROM content_svc.test_questions tq
           JOIN content_svc.tests t ON t.id = tq.test_id
           WHERE tq.question_id = ANY($1) AND tq.test_id <> $2 AND ${measurementTestSql('t')}
             AND t.status <> 'archived' AND t.deleted_at IS NULL`,
          [rows.filter((r) => !released.includes(r)).map((r) => r.id), id],
        )
      : [];

    const created: { id: string; title: string }[] = [];
    if (recreate && released.length) {
      const LISTENING = ['P1', 'P2', 'P3', 'P4'];
      const sets: {
        title: string;
        type: CreateTestDto['type'];
        rows: typeof released;
      }[] =
        recreate === 'parts'
          ? PART_CODES.map((code) => ({
              title: `${test.title} · Part ${code.slice(1)}`,
              type: 'part_practice',
              rows: released.filter((r) => r.part === code),
            }))
          : [
              {
                title: `${test.title} · Mini Nghe`,
                type: 'mini_test',
                rows: released.filter((r) => LISTENING.includes(r.part)),
              },
              {
                title: `${test.title} · Mini Đọc`,
                type: 'mini_test',
                rows: released.filter((r) => !LISTENING.includes(r.part)),
              },
            ];
      for (const set of sets.filter((s) => s.rows.length)) {
        const parts: Blueprint['parts'] = {};
        for (const code of new Set(set.rows.map((r) => r.part))) {
          const own = set.rows.filter((r) => r.part === code);
          const groups = new Set(own.map((r) => r.passage).filter(Boolean))
            .size;
          parts[code] = groups
            ? { questions: own.length, groups }
            : { questions: own.length };
        }
        const copy = await this.create(
          {
            title: set.title,
            examId: test.examId,
            type: set.type,
            questionIds: set.rows.map((r) => r.id),
            blueprint: { parts },
          },
          userId,
        );
        created.push({ id: copy.id, title: copy.title });
      }
    }
    return {
      released: released.length,
      moved: toMove.length,
      kept,
      keptIn: keptIn.map((t) => t.title),
      created,
    };
  }

  /** Nhân bản đề (giữ thứ tự câu) thành bản nháp mới — cách duy nhất để sửa đề đã publish. */
  async duplicate(id: string, userId: string, title?: string) {
    const src = await this.testRepo.findOne({ where: { id } });
    if (!src) throw new NotFoundException(`Test ${id} not found`);
    const newTitle = title?.trim() || (await this._copyTitle(src.title));
    const pivots = await this.testQuestionRepo.find({
      where: { testId: id },
      order: { orderNo: 'ASC' },
    });
    const copy = await this.testRepo.save(
      this.testRepo.create({
        title: newTitle,
        examId: src.examId,
        type: src.type,
        skill: src.skill,
        blueprint: src.blueprint,
        durationMinutes: src.durationMinutes,
        difficulty: src.difficulty,
        totalQuestions: pivots.length,
        status: 'draft',
        createdBy: userId,
      }),
    );
    await this.testQuestionRepo.save(
      pivots.map((tq) =>
        this.testQuestionRepo.create({
          testId: copy.id,
          questionId: tq.questionId,
          orderNo: tq.orderNo,
        }),
      ),
    );
    return this._findOneRaw(copy.id);
  }

  /** Lỗi chặn publish và cảnh báo theo khung đề. */
  async publishCheck(id: string) {
    const { blocking, warnings } = await this.builder(id);
    return { blocking, warnings };
  }

  /**
   * Trình tạo đề: tiến độ từng Part so với khung, các mục đã có (câu lẻ / nhóm câu, theo thứ tự),
   * lỗi chặn và cảnh báo (docs/chuan_de_toeic_lr.md §2).
   */
  async builder(id: string) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);
    const questions = await this._orderedQuestions(id, true);
    const check = checkTest(test, questions);
    const overlap = await this._overlapWarning(
      id,
      questions.map((q) => q.id),
    );
    if (overlap) check.warnings.push(overlap);
    if (isMeasurementTest(test))
      check.warnings.push(
        ...(await this._measurementWarnings(
          id,
          questions.map((q) => q.id),
        )),
      );
    const conflict = await this._poolConflictMessage(
      test,
      questions.map((q) => q.id),
    );
    // Đề đã publish không sửa được danh sách câu → chỉ cảnh báo; còn lại chặn publish.
    if (conflict)
      (test.status === 'published' ? check.warnings : check.blocking).push(
        conflict,
      );
    return {
      test: {
        id: test.id,
        title: test.title,
        type: test.type,
        skill: test.skill,
        status: test.status,
        durationMinutes: test.durationMinutes,
        blueprint: test.blueprint,
        totalQuestions: test.totalQuestions,
      },
      ...check,
      // Phần còn thiếu so với khung, tách sẵn thành các lô sinh (tạo đề bằng AI)
      missing: testShortage(test, check.parts),
    };
  }

  /** Cảnh báo khi nhiều câu của đề đã nằm trong các đề đang publish khác (học viên sẽ gặp lại). */
  private async _overlapWarning(id: string, questionIds: string[]) {
    if (questionIds.length === 0) return null;
    const [row]: { shared: number; tests: number }[] =
      await this.testRepo.manager.query(
        `SELECT count(DISTINCT tq.question_id)::int AS shared, count(DISTINCT tq.test_id)::int AS tests
         FROM content_svc.test_questions tq
         JOIN content_svc.tests t ON t.id = tq.test_id
         WHERE tq.question_id = ANY($1) AND tq.test_id <> $2
           AND t.status = 'published' AND t.deleted_at IS NULL AND NOT t.is_ai_generated`,
        [questionIds, id],
      );
    const pct = Math.round((row.shared / questionIds.length) * 100);
    return pct >= 30
      ? `${pct}% câu của đề này đã có trong ${row.tests} đề đang publish khác; học viên làm nhiều đề sẽ gặp lại câu cũ.`
      : null;
  }

  /**
   * Cảnh báo riêng cho đề đo (docs/phan_tich_sinh_bang_ai.md §7, ráp đề tự động ATA):
   * - câu đang nằm trong đề đo khác chưa lưu trữ (đề đo song song phải không trùng câu);
   * - cặp câu quá giống nhau trong cùng đề (embedding, cùng ngưỡng gắn cờ khi sinh AI);
   * - phân bố độ khó lệch (một mức chiếm quá nửa đề, hoặc thiếu hẳn câu dễ / khó).
   */
  private async _measurementWarnings(id: string, questionIds: string[]) {
    if (questionIds.length === 0) return [];
    const m = this.testRepo.manager;
    const warnings: string[] = [];

    const shared: { title: string; n: number }[] = await m.query(
      `SELECT t.title, count(DISTINCT tq.question_id)::int AS n
       FROM content_svc.test_questions tq JOIN content_svc.tests t ON t.id = tq.test_id
       WHERE tq.question_id = ANY($1) AND tq.test_id <> $2 AND ${measurementTestSql('t')}
         AND t.status <> 'archived' AND t.deleted_at IS NULL
       GROUP BY t.id, t.title ORDER BY n DESC`,
      [questionIds, id],
    );
    if (shared.length)
      warnings.push(
        `Đề đo này dùng chung câu với đề đo khác: ${shared
          .slice(0, 3)
          .map((s) => `${s.title} (${s.n} câu)`)
          .join(
            ', ',
          )}. Học viên làm cả hai đề sẽ gặp lại câu, điểm dự đoán bị thổi lên.`,
      );

    const similar: { a: string | null; b: string | null; sim: number }[] =
      await m.query(
        `SELECT coalesce(pa.code, qa.code) AS a, coalesce(pb.code, qb.code) AS b,
                1 - (qa.embedding <=> qb.embedding) AS sim
         FROM content_svc.questions qa
         JOIN content_svc.questions qb ON qa.id < qb.id AND qb.id = ANY($1)
           AND qa.part_id = qb.part_id AND qa.passage_id IS DISTINCT FROM qb.passage_id
         LEFT JOIN content_svc.passages pa ON pa.id = qa.passage_id
         LEFT JOIN content_svc.passages pb ON pb.id = qb.passage_id
         WHERE qa.id = ANY($1) AND qa.embedding IS NOT NULL AND qb.embedding IS NOT NULL
           AND 1 - (qa.embedding <=> qb.embedding) >= 0.9
         ORDER BY sim DESC LIMIT 3`,
        [questionIds],
      );
    if (similar.length)
      warnings.push(
        `Có câu quá giống nhau trong cùng đề: ${similar
          .map(
            (s) =>
              `${s.a ?? '?'} ~ ${s.b ?? '?'} (${Number(s.sim).toFixed(2)})`,
          )
          .join(', ')}. Nên thay một câu của mỗi cặp.`,
      );

    const levels: { difficulty: string | null; n: number }[] = await m.query(
      `SELECT difficulty, count(*)::int AS n FROM content_svc.questions
       WHERE id = ANY($1) GROUP BY difficulty`,
      [questionIds],
    );
    const known = levels.filter((l) => l.difficulty);
    const total = known.reduce((s, l) => s + l.n, 0);
    if (total >= 20) {
      const share = (d: string) =>
        (known.find((l) => l.difficulty === d)?.n ?? 0) / total;
      const label: Record<string, string> = {
        easy: 'Dễ',
        medium: 'Vừa',
        hard: 'Khó',
      };
      const top = known.find((l) => l.n / total > 0.6);
      if (top)
        warnings.push(
          `Độ khó lệch: ${Math.round(share(top.difficulty!) * 100)}% câu ở mức ${label[top.difficulty!] ?? top.difficulty}; đề đo nên trải đủ Dễ / Vừa / Khó.`,
        );
      else if (share('easy') < 0.1 || share('hard') < 0.1)
        warnings.push(
          // Làm tròn xuống: 9,98% hiện "9%" cho khớp ngưỡng 10%
          `Độ khó lệch: Dễ ${Math.floor(share('easy') * 100)}%, Khó ${Math.floor(share('hard') * 100)}%; đề đo nên có cả câu dễ lẫn câu khó để phân loại được người học.`,
        );
    }
    return warnings;
  }

  /** "Đề A (bản sao 2)": bỏ hậu tố bản sao cũ rồi đánh số tiếp theo. */
  private async _copyTitle(title: string) {
    const base = title.replace(/\s*\(bản sao(?: \d+)?\)$/, '');
    const rows: { title: string }[] = await this.testRepo.manager.query(
      `SELECT title FROM content_svc.tests WHERE deleted_at IS NULL AND title LIKE $1`,
      [`${base} (bản sao%`],
    );
    const used = rows.map((r) => {
      const m = r.title.match(/\(bản sao(?: (\d+))?\)$/);
      return m ? Number(m[1] ?? 1) : 0;
    });
    const next = used.length ? Math.max(...used) + 1 : 1;
    return next === 1 ? `${base} (bản sao)` : `${base} (bản sao ${next})`;
  }

  /**
   * Tự lấp các ô còn trống bằng câu / nhóm đã duyệt, ít được dùng nhất, đúng cấu trúc Part.
   * Trả số mục đã thêm và những Part không đủ câu trong ngân hàng.
   */
  async autofill(id: string) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);
    this._assertEditable(test);
    const { parts } = await this.builder(id);
    const targets = targetsFor(test);
    const ids: string[] = [];
    const shortages: string[] = [];

    for (const code of Object.keys(targets) as PartCode[]) {
      const target = targets[code] ?? {};
      const progress = parts.find((p) => p.code === code);
      const cur = progress?.current ?? { questions: 0, groups: 0 };
      const isGroup = ['P3', 'P4', 'P6', 'P7'].includes(code);
      const missing = isGroup
        ? (target.groups ?? 0) - cur.groups
        : (target.questions ?? 0) - cur.questions;
      if (missing <= 0) continue;

      const cands = await this._candidates(test, code, isGroup);
      let picked: Candidate[];
      if (code === 'P7' && test.type === 'full_test') {
        const items = progress?.items ?? [];
        const singlesNow = items.filter((x) => x.size < 5);
        const multisNow = items.filter((x) => x.size === 5);
        picked = pickPart7(cands, {
          singles: 10 - singlesNow.length,
          singleQuestions: 29 - singlesNow.reduce((s, x) => s + x.size, 0),
          doubles: Math.max(
            0,
            2 - multisNow.filter((x) => x.documents === 2).length,
          ),
          triples: Math.max(
            0,
            3 - multisNow.filter((x) => x.documents !== 2).length,
          ),
        });
      } else {
        picked = pickSimple(cands, {
          items: missing,
          size: { P3: 3, P4: 3, P6: 4 }[code as string],
        });
      }
      ids.push(...picked.flatMap((c) => c.questionIds));
      const got = picked.length;
      if (got < missing)
        shortages.push(
          `${code.replace('P', 'Part ')}: ngân hàng chỉ còn ${got}/${missing} ${isGroup ? 'nhóm' : 'câu'} đã duyệt phù hợp.`,
        );
    }

    if (ids.length) await this.addQuestions(id, ids);
    return { added: ids.length, shortages, ...(await this.builder(id)) };
  }

  /** Ứng viên đã duyệt của một Part, chưa có trong đề, kèm số đề đang dùng. */
  private async _candidates(
    test: Test,
    partCode: PartCode,
    isGroup: boolean,
  ): Promise<Candidate[]> {
    const testId = test.id;
    const inPool = `q.pool = '${requiredPool(test)}'`;
    // Đề đo: không lấy câu đang nằm trong đề đo khác chưa lưu trữ, để các đề đo song song không trùng câu
    // (học viên làm đề thứ hai không gặp lại câu, điểm dự đoán không bị thổi lên)
    const notInOtherMeasurement = isMeasurementTest(test)
      ? `NOT ${inMeasurementSql('q.id')}`
      : 'TRUE';
    const usage = `(SELECT count(DISTINCT t.id) FROM content_svc.test_questions u
                     JOIN content_svc.tests t ON t.id = u.test_id
                     WHERE u.question_id = q.id AND t.deleted_at IS NULL AND NOT t.is_ai_generated)`;
    const notInTest = `NOT EXISTS (SELECT 1 FROM content_svc.test_questions x
                        WHERE x.test_id = $2 AND x.question_id = q.id)`;
    if (!isGroup) {
      const rows: { id: string; usage: number }[] =
        await this.testRepo.manager.query(
          `SELECT q.id, ${usage}::int AS usage
           FROM content_svc.questions q JOIN content_svc.parts pt ON pt.id = q.part_id
           WHERE pt.code = $1 AND q.passage_id IS NULL AND q.deleted_at IS NULL
             AND q.review_status = 'approved' AND ${notInTest} AND ${inPool}
             AND ${notInOtherMeasurement}`,
          [partCode, testId],
        );
      return rows.map((r) => ({
        id: r.id,
        questionIds: [r.id],
        size: 1,
        documents: null,
        usage: r.usage,
      }));
    }
    const rows: {
      id: string;
      qids: string[];
      size: number;
      docs: number | null;
      usage: number;
    }[] = await this.testRepo.manager.query(
      `SELECT p.id,
              array_agg(q.id ORDER BY q.group_order NULLS LAST, (SELECT MIN(o.order_no) FROM content_svc.test_questions o
                                       WHERE o.question_id = q.id) NULLS LAST, q.created_at, q.id) AS qids,
              count(*)::int AS size,
              CASE WHEN p.documents IS NULL THEN NULL ELSE jsonb_array_length(p.documents) END AS docs,
              MAX(${usage})::int AS usage
       FROM content_svc.passages p
       JOIN content_svc.parts pt ON pt.id = p.part_id
       JOIN content_svc.questions q ON q.passage_id = p.id AND q.deleted_at IS NULL
       WHERE pt.code = $1 AND p.deleted_at IS NULL AND ${notInTest}
       GROUP BY p.id
       HAVING bool_and(q.review_status = 'approved') AND bool_and(${inPool})
          AND bool_and(${notInOtherMeasurement})`,
      [partCode, testId],
    );
    return rows.map((r) => ({
      id: r.id,
      questionIds: r.qids,
      size: r.size,
      documents: r.docs,
      usage: r.usage,
    }));
  }

  // ──────────────────────────────────────────────
  // ADD QUESTIONS
  // ──────────────────────────────────────────────

  /**
   * Thêm câu hỏi vào đề thi. order_no tự động tăng dần từ số lớn nhất hiện có.
   * Bỏ qua nếu câu hỏi đã có trong đề (idempotent).
   */
  async addQuestions(id: string, questionIds: string[]) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);
    this._assertEditable(test);

    // Validate tất cả câu hỏi tồn tại
    const questions = await this.questionRepo.findBy({ id: In(questionIds) });
    if (questions.length !== questionIds.length) {
      throw new BadRequestException('Một hoặc nhiều Question ID không tồn tại');
    }
    await this._assertPoolAllowed(test, questionIds);

    // Lấy câu hỏi đã có trong đề để tránh trùng lặp
    const existing = await this.testQuestionRepo.find({
      where: { testId: id },
    });
    const existingIds = new Set(existing.map((tq) => tq.questionId));

    // Số order_no lớn nhất hiện tại
    const maxOrder = existing.reduce(
      (max, tq) => Math.max(max, tq.orderNo ?? 0),
      0,
    );

    const newPivots: TestQuestion[] = [];
    let nextOrder = maxOrder + 1;

    for (const q of questions) {
      if (!existingIds.has(q.id)) {
        newPivots.push(
          this.testQuestionRepo.create({
            testId: id,
            questionId: q.id,
            orderNo: nextOrder++,
          }),
        );
      }
    }

    if (newPivots.length > 0) {
      await this.testQuestionRepo.save(newPivots);
      await this._normalizeOrder(id);
      await this._refreshDerived(id, true);
    }

    return this._findOneRaw(id);
  }

  // ──────────────────────────────────────────────
  // REMOVE QUESTION
  // ──────────────────────────────────────────────

  /**
   * Xóa câu hỏi khỏi đề và compact lại order_no liên tục.
   */
  async removeQuestion(id: string, questionId: string) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);
    this._assertEditable(test);

    const pivot = await this.testQuestionRepo.findOne({
      where: { testId: id, questionId },
    });
    if (!pivot) {
      throw new NotFoundException(
        `Question ${questionId} không có trong đề thi này`,
      );
    }

    await this.testQuestionRepo.delete({ testId: id, questionId });

    // Compact lại order_no
    const remaining = await this.testQuestionRepo.find({
      where: { testId: id },
      order: { orderNo: 'ASC' },
    });
    for (let i = 0; i < remaining.length; i++) {
      remaining[i].orderNo = i + 1;
    }
    if (remaining.length > 0) {
      await this.testQuestionRepo.save(remaining);
    }

    await this._refreshDerived(id);

    return { message: 'Question removed from test', testId: id, questionId };
  }

  /** Gỡ nhiều câu khỏi đề nháp rồi đánh lại số liên tục. */
  async removeQuestions(id: string, questionIds: string[]) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);
    this._assertEditable(test);
    await this.testQuestionRepo.delete({
      testId: id,
      questionId: In(questionIds),
    });
    const remaining = await this.testQuestionRepo.find({
      where: { testId: id },
      order: { orderNo: 'ASC' },
    });
    remaining.forEach((tq, i) => (tq.orderNo = i + 1));
    if (remaining.length) await this.testQuestionRepo.save(remaining);
    await this._refreshDerived(id, true);
    return this.builder(id);
  }

  // ──────────────────────────────────────────────
  // REORDER QUESTIONS
  // ──────────────────────────────────────────────

  /**
   * Sắp xếp lại thứ tự câu hỏi trong đề (cho phép drag-and-drop ở admin UI).
   */
  async reorderQuestions(id: string, dto: ReorderQuestionsDto) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);
    this._assertEditable(test);

    const existing = await this.testQuestionRepo.find({
      where: { testId: id },
    });
    const existingIds = new Set(existing.map((tq) => tq.questionId));

    // Kiểm tra tất cả questionId trong dto phải thuộc đề thi
    for (const item of dto.orders) {
      if (!existingIds.has(item.questionId)) {
        throw new BadRequestException(
          `Question ${item.questionId} không có trong đề thi này`,
        );
      }
    }

    // Cập nhật order_no
    const updates = dto.orders.map((item) => {
      const pivot = existing.find((tq) => tq.questionId === item.questionId)!;
      pivot.orderNo = item.orderNo;
      return pivot;
    });

    await this.testQuestionRepo.save(updates);
    await this._normalizeOrder(id);
    return this._findOneRaw(id);
  }

  // ──────────────────────────────────────────────
  // DELETE
  // ──────────────────────────────────────────────

  async remove(id: string) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);
    // Đề đã publish có thể đã có bài làm; trang kết quả của học viên cần đọc lại đề → chỉ lưu trữ
    if (test.status !== 'draft') {
      throw new BadRequestException(
        'Chỉ xóa được đề nháp. Đề đã publish hãy lưu trữ để giữ lịch sử làm bài của học viên.',
      );
    }

    await this.testRepo.softDelete(id);
    return { message: 'Test deleted successfully', id };
  }

  // ──────────────────────────────────────────────
  // PRIVATE HELPERS
  // ──────────────────────────────────────────────

  /** Người soạn đề (quyền test.manage): thấy đề nháp / lưu trữ và đáp án đúng */
  private _isPrivileged(perms: string[]) {
    return perms.includes('test.manage');
  }

  /** Thông báo khi có câu trong `questionIds` sai kho so với đề `test` (question-pool.ts). */
  private async _poolConflictMessage(
    test: Parameters<typeof requiredPool>[0],
    questionIds: string[],
  ): Promise<string | null> {
    if (questionIds.length === 0) return null;
    const pool: QuestionPool = requiredPool(test);
    const [row]: { n: number }[] = await this.testRepo.manager.query(
      `SELECT count(*)::int AS n FROM content_svc.questions
       WHERE id = ANY($1) AND pool <> $2`,
      [questionIds, pool],
    );
    return row.n > 0 ? poolConflictMessage(pool, row.n) : null;
  }

  private async _assertPoolAllowed(
    test: Parameters<typeof requiredPool>[0],
    questionIds: string[],
  ) {
    const msg = await this._poolConflictMessage(test, questionIds);
    if (msg) throw new BadRequestException(msg);
  }

  /** Đề đã publish/lưu trữ có thể đã có bài làm → không đổi danh sách câu. */
  private _assertEditable(test: Test) {
    if (test.status !== 'draft') {
      throw new BadRequestException(
        'Chỉ sửa được câu hỏi của đề nháp. Đề đã publish hoặc lưu trữ thì hãy nhân bản ra đề mới.',
      );
    }
  }

  /** Câu hỏi của đề theo order_no, kèm part + passage (để kiểm tra khung, audio). */
  private async _orderedQuestions(id: string, withDetails = false) {
    const tqs = await this.testQuestionRepo.find({
      where: { testId: id },
      relations: withDetails
        ? {
            question: {
              part: true,
              passage: { type: true },
              questionFormats: true,
            },
          }
        : { question: { part: true, passage: true } },
      order: { orderNo: 'ASC' },
    });
    return tqs.map((tq) => tq.question);
  }

  /**
   * Xếp lại order_no: theo Part 1 → 7, giữ thứ tự tương đối của các mục trong Part,
   * và các câu của một nhóm luôn liền một khối (đặt tại vị trí câu đầu tiên của nhóm).
   */
  private async _normalizeOrder(id: string) {
    const pivots = await this.testQuestionRepo.find({
      where: { testId: id },
      relations: { question: { part: true, passage: true } },
      order: { orderNo: 'ASC' },
    });
    const key = (tq: TestQuestion) =>
      tq.question.passage?.id ?? `q:${tq.questionId}`;
    const firstPos = new Map<string, number>();
    pivots.forEach((tq, i) => {
      if (!firstPos.has(key(tq))) firstPos.set(key(tq), i);
    });
    const sorted = pivots
      .map((tq, i) => ({ tq, i }))
      .sort(
        (a, b) =>
          a.tq.question.part.code.localeCompare(b.tq.question.part.code) ||
          firstPos.get(key(a.tq))! - firstPos.get(key(b.tq))! ||
          a.i - b.i,
      )
      .map((x) => x.tq);
    const changed = sorted.filter((tq, i) => tq.orderNo !== i + 1);
    if (changed.length === 0) return;
    sorted.forEach((tq, i) => (tq.orderNo = i + 1));
    await this.testQuestionRepo.save(sorted);
  }

  /** Cập nhật lại totalQuestions và skill sau khi thêm/gỡ câu. */
  /**
   * Cập nhật totalQuestions và skill. `withDuration`: khi thêm / gỡ câu, thời lượng của đề không phải
   * Full test được tính lại theo số câu (admin sửa lại được sau khi dựng xong).
   */
  private async _refreshDerived(id: string, withDuration = false) {
    const questions = await this._orderedQuestions(id);
    const patch: Partial<Test> = {
      totalQuestions: questions.length,
      skill: inferSkill(questions) as any,
    };
    if (withDuration) {
      const test = await this.testRepo.findOne({ where: { id } });
      if (test && test.type !== 'full_test')
        patch.durationMinutes = defaultDuration(test.type, questions);
    }
    await this.testRepo.update(id, patch);
  }

  /** Load test kèm questions theo order_no, không filter theo status/role (dùng nội bộ) */
  private async _findOneRaw(id: string) {
    const test = await this.testRepo.findOne({ where: { id } });
    const testQuestions = await this.testQuestionRepo.find({
      where: { testId: id },
      relations: { question: { part: true, questionType: true } },
      order: { orderNo: 'ASC' },
    });

    return {
      id: test!.id,
      examId: test!.examId,
      title: test!.title,
      type: test!.type,
      skill: test!.skill,
      durationMinutes: test!.durationMinutes,
      difficulty: test!.difficulty,
      totalQuestions: test!.totalQuestions,
      isAiGenerated: test!.isAiGenerated,
      status: test!.status,
      createdBy: test!.createdBy,
      createdAt: test!.createdAt,
      questions: testQuestions.map((tq) => ({
        orderNo: tq.orderNo,
        id: tq.question.id,
        content: tq.question.content,
        difficulty: tq.question.difficulty,
        part: tq.question.part,
        questionType: tq.question.questionType,
      })),
    };
  }

  private _toPublicQuestionDto(question: Question, choices: Choice[]) {
    return {
      id: question.id,
      content: question.content,
      audioUrl: question.audioUrl,
      imageUrl: question.imageUrl,
      // Ghi công ảnh kho ảnh (Unsplash) phải hiện cùng ảnh
      imageCredit: question.imageCredit,
      difficulty: question.difficulty,
      part: question.part,
      questionType: question.questionType,
      translation: question.translation,
      passage: question.passage ?? null,
      choices: choices.map((c) => ({
        id: c.id,
        label: c.label,
        content: c.content,
        translation: (c as any).translation, // in case choice translation is still needed
        // isCorrect bị ẩn với học viên
      })),
    };
  }

  private _toAdminQuestionDto(question: Question, choices: Choice[]) {
    return {
      ...this._toPublicQuestionDto(question, choices),
      explanation: question.explanation,
      reviewStatus: question.reviewStatus,
      reviewedBy: question.reviewedBy,
      isAiGenerated: question.isAiGenerated,
      choices: choices.map((c) => ({
        id: c.id,
        label: c.label,
        content: c.content,
        translation: (c as any).translation,
        isCorrect: c.isCorrect, // Hiện isCorrect cho admin/content_manager
      })),
    };
  }

  // ──────────────────────────────────────────────
  // PRACTICE POOL COVERAGE (trang "Kho luyện tập" của admin)
  // ──────────────────────────────────────────────

  /**
   * Độ phủ kho đề theo khung Full test (exam-coverage.ts). Đếm theo đúng ứng viên của Tự lấp đề đo:
   * kho đề, đã duyệt, chưa nằm trong đề đo nào chưa lưu trữ; cộng câu / nhóm kho đề đang chờ duyệt.
   * Nhóm câu: "đã duyệt" khi mọi câu đã duyệt, bỏ qua nhóm có câu bị trả lại.
   */
  async examCoverage() {
    const m = this.testRepo.manager;
    const singles: { part: PartCode; status: string; used: boolean }[] =
      await m.query(
        `SELECT pt.code AS part, q.review_status AS status, ${inMeasurementSql('q.id')} AS used
         FROM content_svc.questions q JOIN content_svc.parts pt ON pt.id = q.part_id
         WHERE q.passage_id IS NULL AND q.deleted_at IS NULL AND q.pool = 'exam'
           AND pt.code IN ('P1', 'P2', 'P5') AND q.review_status IN ('approved', 'pending', 'draft')`,
      );
    const groups: {
      part: PartCode;
      size: number;
      docs: number | null;
      approved: boolean;
      rejected: boolean;
      graphic: boolean;
      used: boolean;
    }[] = await m.query(
      `SELECT pt.code AS part, count(*)::int AS size,
              CASE WHEN p.documents IS NULL THEN NULL ELSE jsonb_array_length(p.documents) END AS docs,
              bool_and(q.review_status = 'approved') AS approved,
              bool_or(q.review_status = 'rejected') AS rejected,
              bool_or(EXISTS (SELECT 1 FROM content_svc.question_question_formats x
                              JOIN content_svc.question_formats f ON f.id = x.format_id
                              WHERE x.question_id = q.id AND f.code = 'graphic')) AS graphic,
              bool_or(${inMeasurementSql('q.id')}) AS used
       FROM content_svc.passages p
       JOIN content_svc.parts pt ON pt.id = p.part_id
       JOIN content_svc.questions q ON q.passage_id = p.id AND q.deleted_at IS NULL
       WHERE p.deleted_at IS NULL AND pt.code IN ('P3', 'P4', 'P6', 'P7')
       GROUP BY pt.code, p.id, p.documents
       HAVING bool_and(q.pool = 'exam')`,
    );
    const units: CoverageUnit[] = [
      ...singles
        .filter((r) => !(r.status === 'approved' && r.used))
        .map((r) => ({
          part: r.part,
          size: 1,
          documents: null,
          graphic: false,
          status:
            r.status === 'approved'
              ? ('available' as const)
              : ('pending' as const),
        })),
      ...groups
        .filter((r) => !r.rejected && !r.used)
        .map((r) => ({
          part: r.part,
          size: r.size,
          documents: r.docs,
          graphic: r.graphic,
          status: r.approved ? ('available' as const) : ('pending' as const),
        })),
    ];
    return examCoverage(units);
  }

  /**
   * Số câu kho luyện theo chủ đề ngữ pháp và theo Part, tách độ khó × trạng thái duyệt (chỉ đếm
   * approved / pending). Đếm theo đúng cách generateTargeted chọn câu: chủ đề ngữ pháp = câu lẻ Part 5;
   * Part nhóm câu đếm thêm số nhóm (nhóm "đã duyệt" khi mọi câu của nhóm đã duyệt).
   */
  async practiceCoverage() {
    const m = this.testRepo.manager;
    type Row = {
      id: number;
      difficulty: string | null;
      status: string;
      n: number;
    };
    const pool = `q.pool = 'practice' AND q.deleted_at IS NULL AND q.review_status IN ('approved', 'pending')`;

    const topics: { id: number; code: string; name: string }[] = await m.query(
      `SELECT id, code, name FROM content_svc.grammar_topics
       WHERE review_status = 'approved' ORDER BY id`,
    );
    const topicRows: Row[] = await m.query(
      `SELECT g.topic_id AS id, q.difficulty, q.review_status AS status, count(*)::int AS n
       FROM content_svc.questions q
       JOIN content_svc.question_grammar_topics g ON g.question_id = q.id
       WHERE ${pool} AND q.passage_id IS NULL
       GROUP BY 1, 2, 3`,
    );
    const parts: { id: number; code: string; name: string; skill: string }[] =
      await m.query(
        `SELECT id, code, name, skill FROM content_svc.parts ORDER BY code`,
      );
    const partRows: Row[] = await m.query(
      `SELECT q.part_id AS id, q.difficulty, q.review_status AS status, count(*)::int AS n
       FROM content_svc.questions q WHERE ${pool}
       GROUP BY 1, 2, 3`,
    );
    // Dạng câu Listening theo Part: Part 1/2 có dạng riêng (question_formats.part_id), Part 3/4 dùng chung bộ dạng
    // (P34_FORMATS, mỗi Part một dòng). Đếm câu theo (dạng, Part), cùng điều kiện độ khó × duyệt như Part.
    const formats: {
      id: number;
      code: string;
      name: string;
      partId: number;
      partCode: string;
    }[] = await m.query(
      `SELECT f.id, f.code, f.name, p.id AS "partId", p.code AS "partCode"
       FROM content_svc.question_formats f
       JOIN content_svc.parts p
         ON (p.code IN ('P1', 'P2') AND f.part_id = p.id)
         OR (p.code IN ('P3', 'P4') AND f.code = ANY($1))
       ORDER BY p.code, f.id`,
      [P34_FORMATS],
    );
    const formatRows: (Row & { partId: number })[] = await m.query(
      `SELECT f.format_id AS id, q.part_id AS "partId", q.difficulty, q.review_status AS status,
              count(DISTINCT q.id)::int AS n
       FROM content_svc.questions q
       JOIN content_svc.question_question_formats f ON f.question_id = q.id
       WHERE ${pool}
       GROUP BY 1, 2, 3, 4`,
    );
    // Hội thoại nhiều người nói (Part 3): câu thuộc hội thoại có từ MULTI_SPEAKER_MIN người nói
    const speakerRows: Row[] = await m.query(
      `SELECT 0 AS id, q.difficulty, q.review_status AS status, count(*)::int AS n
       FROM content_svc.questions q
       JOIN content_svc.passages ps ON ps.id = q.passage_id
       WHERE ${pool} AND ps.speaker_count >= ${MULTI_SPEAKER_MIN}
       GROUP BY 2, 3`,
    );
    const groupRows: { id: number; status: string }[] = await m.query(
      `SELECT part_id AS id, CASE WHEN bool_and(review_status = 'approved')
                THEN 'approved' ELSE 'pending' END AS status
       FROM content_svc.questions q
       WHERE ${pool} AND q.passage_id IS NOT NULL
       GROUP BY part_id, passage_id`,
    );

    const counts = (rows: Row[], id: number) => {
      const out: Record<string, { approved: number; pending: number }> = {};
      for (const r of rows.filter((x) => x.id === id)) {
        const d = r.difficulty ?? 'unknown';
        out[d] ??= { approved: 0, pending: 0 };
        out[d][r.status as 'approved' | 'pending'] += r.n;
      }
      return out;
    };

    return {
      topics: topics.map((t) => ({
        ...t,
        byDifficulty: counts(topicRows, t.id),
      })),
      formats: [
        ...formats
          .map((f) => ({
            ...f,
            byDifficulty: counts(
              formatRows.filter((r) => r.partId === f.partId),
              f.id,
            ),
          }))
          // 'purpose' trùng nghĩa với main-idea: chỉ hiện khi kho đã có câu gắn dạng này
          .filter(
            (f) => f.code !== 'purpose' || Object.keys(f.byDifficulty).length,
          ),
        ...(parts.find((p) => p.code === 'P3')
          ? [
              {
                id: 0,
                code: 'multi-speaker',
                name: `Hội thoại ${MULTI_SPEAKER_MIN} người nói`,
                partId: parts.find((p) => p.code === 'P3')!.id,
                partCode: 'P3',
                byDifficulty: counts(speakerRows, 0),
              },
            ]
          : []),
      ],
      parts: parts.map((p) => {
        const groups = groupRows.filter((g) => g.id === p.id);
        return {
          ...p,
          byDifficulty: counts(partRows, p.id),
          groups: {
            approved: groups.filter((g) => g.status === 'approved').length,
            pending: groups.filter((g) => g.status === 'pending').length,
          },
        };
      }),
    };
  }

  /**
   * Các cách luyện Listening theo từng Part cho trang Luyện tập của học viên, kèm số câu / số bài đang có trong kho
   * luyện (đếm theo đúng điều kiện generateTargeted): Part 1 / 2 theo dạng câu riêng (câu lẻ); Part 3 / 4 theo dạng câu
   * dùng chung (lấy trọn nhóm 3 câu, đếm số bài); Part 3 thêm hội thoại 3 người nói. Mỗi mục mang sẵn topicType / topicId
   * / partCode để gửi nguyên cho POST /tests/generate-targeted.
   */
  async listeningPracticeOptions() {
    const m = this.testRepo.manager;
    const pool = practicePoolSql('q');
    const formats: {
      id: number;
      code: string;
      name: string;
      part: string | null;
    }[] = await m.query(
      `SELECT f.id, f.code, f.name, p.code AS part
         FROM content_svc.question_formats f
         LEFT JOIN content_svc.parts p ON p.id = f.part_id
        WHERE p.code IN ('P1', 'P2') OR f.code = ANY($1)
        ORDER BY f.id`,
      [P34_FORMATS],
    );
    // Part 1 / 2: câu lẻ đúng dạng
    const single: { id: number; n: number }[] = await m.query(
      `SELECT f.format_id AS id, count(DISTINCT q.id)::int AS n
         FROM content_svc.questions q
         JOIN content_svc.parts p ON p.id = q.part_id
         JOIN content_svc.question_question_formats f ON f.question_id = q.id
        WHERE p.code IN ('P1', 'P2') AND q.passage_id IS NULL AND ${pool}
        GROUP BY 1`,
    );
    // Part 3 / 4: nhóm có ít nhất 1 câu đúng dạng, kèm số câu của các nhóm đó
    const grouped: {
      part: string;
      id: number;
      groups: number;
      questions: number;
    }[] = await m.query(
      `WITH hit AS (
         SELECT DISTINCT p.code AS part, f.format_id AS id, q.passage_id
           FROM content_svc.questions q
           JOIN content_svc.parts p ON p.id = q.part_id
           JOIN content_svc.question_question_formats f ON f.question_id = q.id
          WHERE p.code IN ('P3', 'P4') AND q.passage_id IS NOT NULL AND ${pool}
       ), size AS (
         SELECT passage_id, count(*)::int AS n FROM content_svc.questions
          WHERE deleted_at IS NULL GROUP BY passage_id
       )
       SELECT h.part, h.id, count(*)::int AS groups, sum(s.n)::int AS questions
         FROM hit h JOIN size s ON s.passage_id = h.passage_id
        GROUP BY 1, 2`,
    );
    const [speakers]: { groups: number; questions: number }[] = await m.query(
      `SELECT count(DISTINCT q.passage_id)::int AS groups, count(*)::int AS questions
         FROM content_svc.questions q
         JOIN content_svc.passages ps ON ps.id = q.passage_id
        WHERE ps.speaker_count >= ${MULTI_SPEAKER_MIN} AND ps.deleted_at IS NULL AND ${pool}`,
    );

    const singleN = new Map(single.map((r) => [r.id, r.n]));
    const option = (
      f: { id: number; code: string; name: string },
      part: PartCode,
      questions: number,
      groups: number | null,
    ) => ({
      kind: 'format' as const,
      code: f.code,
      name: f.name,
      topicType: 'format' as const,
      topicId: f.id,
      partCode: part,
      questions,
      groups,
    });

    const out: Record<string, ReturnType<typeof option>[]> = {
      P1: [],
      P2: [],
      P3: [],
      P4: [],
    };
    for (const f of formats.filter((x) => x.part)) {
      out[f.part!].push(
        option(f, f.part as PartCode, singleN.get(f.id) ?? 0, null),
      );
    }
    for (const part of ['P3', 'P4'] as const) {
      for (const code of P34_FORMATS) {
        const f = formats.find((x) => x.code === code);
        if (!f) continue;
        const g = grouped.find((r) => r.part === part && r.id === f.id);
        // 'purpose' trùng nghĩa với main-idea: chỉ hiện khi kho đã có câu gắn dạng này
        if (!g && code === 'purpose') continue;
        out[part].push(option(f, part, g?.questions ?? 0, g?.groups ?? 0));
      }
    }
    return {
      ...out,
      speakers: {
        kind: 'speakers' as const,
        code: 'multi-speaker',
        name: `Hội thoại ${MULTI_SPEAKER_MIN} người nói`,
        topicType: 'speakers' as const,
        topicId: MULTI_SPEAKER_MIN,
        partCode: 'P3' as const,
        questions: speakers?.questions ?? 0,
        groups: speakers?.groups ?? 0,
      },
    };
  }

  // ──────────────────────────────────────────────
  // TARGETED PRACTICE GENERATION
  // ──────────────────────────────────────────────

  async generateTargeted(dto: GenerateTargetedDto, userId: string) {
    const limit = dto.limit || 20;

    // Kho luyện (question-pool.ts): câu `practice` đã duyệt, nhóm câu đoạn văn phải duyệt trọn nhóm
    const where = [practicePoolSql('q')];
    const params: unknown[] = [dto.topicId];
    if (dto.topicType === 'grammar' && dto.topicId) {
      // Chủ đề ngữ pháp luyện bằng câu lẻ (Part 5): 1 chỗ trống của Part 6 kéo theo cả đoạn văn
      // với các câu chủ đề khác. analytics-svc đếm số câu có sẵn theo cùng điều kiện.
      where.push(
        `q.passage_id IS NULL`,
        `EXISTS (SELECT 1 FROM content_svc.question_grammar_topics g
           WHERE g.question_id = q.id AND g.topic_id = $1)`,
      );
    } else if (dto.topicType === 'vocab' && dto.topicId) {
      where.push(`EXISTS (SELECT 1 FROM content_svc.question_vocab_topics v
        WHERE v.question_id = q.id AND v.topic_id = $1)`);
    } else if (dto.topicType === 'part' && dto.topicId) {
      where.push(`q.part_id = $1`);
    } else if (dto.topicType === 'format' && dto.topicId) {
      // Listening theo dạng câu (analytics chiều listening_format): Part 1/2 lấy câu lẻ đúng dạng; Part 3/4 lấy TRỌN
      // nhóm có ít nhất 1 câu đúng dạng, không cắt đoạn hội thoại. Số câu có sẵn: practicePoolCounts.byListeningFormat
      where.push(
        `(q.passage_id IN (SELECT q2.passage_id FROM content_svc.questions q2
            JOIN content_svc.parts p2 ON p2.id = q2.part_id
            JOIN content_svc.question_question_formats f ON f.question_id = q2.id
           WHERE f.format_id = $1 AND p2.code IN ('P3', 'P4') AND q2.passage_id IS NOT NULL)
          OR (q.passage_id IS NULL
            AND q.part_id IN (SELECT id FROM content_svc.parts WHERE code IN ('P1', 'P2'))
            AND EXISTS (SELECT 1 FROM content_svc.question_question_formats f
                         WHERE f.question_id = q.id AND f.format_id = $1)))`,
      );
      // Part 3 và 4 dùng chung dạng câu: trang Luyện tập tách theo Part
      if (dto.partCode) {
        params.push(dto.partCode);
        where.push(
          `q.part_id = (SELECT id FROM content_svc.parts WHERE code = $2)`,
        );
      }
    } else if (dto.topicType === 'speakers' && dto.topicId) {
      // Hội thoại có từ topicId người nói trở lên (Part 3 có 3 người): lấy trọn nhóm. Số bài có sẵn: listeningPracticeOptions
      where.push(
        `q.passage_id IN (SELECT ps.id FROM content_svc.passages ps
           WHERE ps.speaker_count >= $1 AND ps.deleted_at IS NULL)`,
      );
    } else {
      throw new BadRequestException(
        'topicId and topicType (grammar/vocab/part/format/speakers) are required',
      );
    }
    const rows: TargetedCandidate[] = await this.testRepo.manager.query(
      `SELECT q.id, q.passage_id AS "passageId", q.group_order AS "groupOrder", q.difficulty
       FROM content_svc.questions q WHERE ${where.join(' AND ')}`,
      params,
    );

    // MỚI (N): bỏ qua câu vừa làm (vd. đã luyện trong 24h qua) — với nhóm câu thì bỏ cả nhóm.
    const excluded = new Set(dto.excludeQuestionIds ?? []);
    const recentPassages = new Set(
      rows
        .filter((r) => excluded.has(r.id) && r.passageId)
        .map((r) => r.passageId),
    );
    const candidates = rows.filter(
      (r) => !excluded.has(r.id) && !recentPassages.has(r.passageId),
    );

    // Câu đã có trong bài luyện trước của người học này (test do chính họ tạo qua endpoint này):
    // pickTargeted ưu tiên câu chưa làm, rồi câu làm lâu nhất.
    if (candidates.length) {
      const seen: { questionId: string; seenAt: Date }[] =
        await this.testRepo.manager.query(
          `SELECT tq.question_id AS "questionId", max(t.created_at) AS "seenAt"
           FROM content_svc.test_questions tq
           JOIN content_svc.tests t ON t.id = tq.test_id
           WHERE t.created_by = $1 AND tq.question_id = ANY($2::uuid[])
           GROUP BY tq.question_id`,
          [userId, candidates.map((c) => c.id)],
        );
      const seenAt = new Map(
        seen.map((s) => [s.questionId, new Date(s.seenAt).getTime()]),
      );
      for (const c of candidates) c.seenAt = seenAt.get(c.id) ?? null;
    }

    // MỚI (N): ưu tiên đúng độ khó yêu cầu, thiếu câu thì bù độ khó lân cận.
    const pickedIds = pickTargeted(candidates, limit, dto.difficulty);
    if (pickedIds.length === 0) {
      throw new NotFoundException('Chưa có câu hỏi cho chủ đề này');
    }
    const pos = new Map(pickedIds.map((qid, i) => [qid, i]));
    const questions = (
      await this.questionRepo.find({
        where: { id: In(pickedIds) },
        relations: { part: true },
      })
    ).sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);

    const skill = inferSkill(questions) ?? 'reading';

    // Get an exam ID (fallback to 1 if no general practice exam)
    const exam = await this.examRepo.findOne({
      where: {},
      order: { id: 'ASC' },
    });
    const examId = exam ? exam.id : 1;

    // Create the test
    const test = this.testRepo.create({
      title: `Luyện tập: ${dto.topicName || 'Mục tiêu'}`,
      examId,
      type: 'part_practice',
      skill,
      durationMinutes: Math.ceil((questions.length * 45) / 60), // estimate 45s per question
      difficulty: dto.difficulty || 'medium',
      totalQuestions: questions.length,
      isAiGenerated: true,
      status: 'published',
      createdBy: userId,
    });
    const savedTest = await this.testRepo.save(test);

    // Save test questions
    const pivots = questions.map((q, idx) =>
      this.testQuestionRepo.create({
        testId: savedTest.id,
        questionId: q.id,
        orderNo: idx + 1,
      }),
    );
    await this.testQuestionRepo.save(pivots);
    await this._normalizeOrder(savedTest.id);

    return {
      testId: savedTest.id,
      message: 'Generated targeted test successfully',
    };
  }
}
