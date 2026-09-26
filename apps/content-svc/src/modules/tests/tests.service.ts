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

// Thứ tự ưu tiên bù độ khó lân cận khi không đủ câu đúng độ khó yêu cầu (N).
const DIFFICULTY_NEIGHBORS: Record<string, string[]> = {
  easy: ['easy', 'medium', 'hard'],
  medium: ['medium', 'easy', 'hard'],
  hard: ['hard', 'medium', 'easy'],
};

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
      questions = await this.questionRepo.findBy({ id: In(dto.questionIds) });
      if (questions.length !== dto.questionIds.length) {
        throw new BadRequestException(
          'Một hoặc nhiều Question ID không tồn tại',
        );
      }
    }

    // Tạo đề thi ở trạng thái draft
    const test = this.testRepo.create({
      title: dto.title,
      examId: dto.examId,
      type: dto.type, // fixed missing type mapping
      skill: dto.skill,
      durationMinutes: dto.durationMinutes,
      difficulty: dto.difficulty || 'medium',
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

    const questions = await this.questionRepo.findBy({
      id: In(questionIds),
    });

    if (questions.length === 0) {
      throw new BadRequestException('Không tìm thấy câu hỏi nào hợp lệ');
    }

    // Lấy một examId mặc định (cần để thỏa mãn schema)
    const exam = await this.examRepo.findOne({ where: {} });

    // Tạo đề thi mới
    const test = this.testRepo.create({
      title: `Lộ trình học AI - ${new Date().toLocaleDateString('vi-VN')}`,
      type: 'mini',
      skill: 'mixed',
      examId: exam?.id, // undefined instead of null
      durationMinutes: questions.length * 1, // approx 1 min per question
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

  async findAll(filter: TestFilterDto, userRoles: string[] = []) {
    const { page = 1, limit = 20 } = filter;
    const isPrivileged = this._isPrivileged(userRoles);

    const qb = this.testRepo.createQueryBuilder('t');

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

    const [data, total] = await qb.getManyAndCount();
    return paginate(data, total, page, limit);
  }

  // ──────────────────────────────────────────────
  // READ — ONE (kèm câu hỏi theo thứ tự)
  // ──────────────────────────────────────────────

  async findOne(id: string, userRoles: string[] = []) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);

    const exam = await this.examRepo.findOne({ where: { id: test.examId } });

    const isPrivileged = this._isPrivileged(userRoles);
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
          passage: true,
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
    if (dto.skill !== undefined) test.skill = dto.skill;
    if (dto.durationMinutes !== undefined)
      test.durationMinutes = dto.durationMinutes;
    if (dto.difficulty !== undefined) test.difficulty = dto.difficulty;

    await this.testRepo.save(test);
    return this._findOneRaw(id);
  }

  // ──────────────────────────────────────────────
  // STATUS
  // ──────────────────────────────────────────────

  /**
   * Chuyển trạng thái đề thi.
   * - `content_manager` và `admin` đều publish được.
   * - Không thể đưa từ `published` → `draft`.
   * - `archived` là trạng thái cuối, không thể thay đổi.
   */
  async changeStatus(
    id: string,
    status: 'draft' | 'published' | 'archived' | 'processing',
    userRoles: string[] = [],
  ) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);

    // Kiểm tra quyền publish cho content_manager
    if (status === 'published' && !this._isPrivileged(userRoles)) {
      throw new BadRequestException('Không có quyền publish đề thi');
    }

    if (test.status === 'published' && status === 'draft') {
      throw new BadRequestException(
        'Không thể đưa đề thi đã publish về lại bản nháp (draft).',
      );
    }
    // if (test.status === 'archived') {
    //   throw new BadRequestException(
    //     'Đề thi đã lưu trữ (archived) không thể thay đổi trạng thái.',
    //   );
    // }

    if (status === 'published' && test.status === 'draft') {
      const tqs = await this.testQuestionRepo.find({
        where: { testId: id },
        relations: { question: { passage: { type: true } } },
        order: { orderNo: 'ASC' },
      });

      if (tqs.length === 0) {
        throw new BadRequestException(
          'Không thể publish đề thi rỗng (chưa có câu hỏi).',
        );
      }

      // Group by passage to generate introText and trigger audio merge
      const passageMap = new Map<
        string,
        { start: number; end: number; passage: any; questions: any[] }
      >();
      for (const tq of tqs) {
        if (!tq.question.passage?.id) continue;
        const pid = tq.question.passage.id;
        if (!passageMap.has(pid)) {
          passageMap.set(pid, {
            start: tq.orderNo || 0,
            end: tq.orderNo || 0,
            passage: tq.question.passage,
            questions: [],
          });
        }
        const entry = passageMap.get(pid)!;
        entry.start = Math.min(entry.start, tq.orderNo || 0);
        entry.end = Math.max(entry.end, tq.orderNo || 0);
        entry.questions.push({
          order_no: tq.orderNo,
          content: tq.question.content,
        });
      }

      const passagesToMerge: any[] = [];
      let orderIdx = 1;

      await this.testPassageRepo.delete({ testId: id });

      for (const [pid, data] of passageMap.entries()) {
        const p = data.passage;
        let typeStr = p.type?.code || 'text';
        if (p.partId === 3) typeStr = 'conversation';
        else if (p.partId === 4) typeStr = 'talk';

        let introText = `Questions ${data.start} through ${data.end} refer to the following ${typeStr}.`;
        if (data.start === data.end) {
          introText = `Question ${data.start} refers to the following ${typeStr}.`;
        }

        const tp = this.testPassageRepo.create({
          testId: id,
          passageId: pid,
          orderNo: orderIdx++,
          introText,
          audioUrl: p.audioUrl, // Temporary default to original
        });
        await this.testPassageRepo.save(tp);

        if (p.audioUrl) {
          passagesToMerge.push({
            passage_id: pid,
            intro_text: introText,
            original_audio_url: p.audioUrl,
            questions: data.questions,
          });
        }
      }

      if (passagesToMerge.length > 0) {
        test.status = 'processing';
        await this.testRepo.save(test);

        const aiUrl = process.env.AI_SVC_URL || 'http://ai-svc:8000';
        fetch(`${aiUrl}/generate/test-audio`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            test_id: id,
            passages: passagesToMerge,
          }),
        }).catch((err) =>
          console.error(
            '[TestsService] Failed to trigger AI audio merge:',
            err,
          ),
        );

        return test;
      }
    }

    test.status = status;
    return this.testRepo.save(test);
  }

  /**
   * Cập nhật audio sau khi ai-svc ghép xong toàn bộ test
   */
  async updateTestAudio(
    id: string,
    passages: { passage_id: string; audio_url: string }[],
  ) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);

    if (passages && passages.length > 0) {
      for (const p of passages) {
        await this.testPassageRepo.update(
          { testId: id, passageId: p.passage_id as any }, // casting because passage_id is uuid
          { audioUrl: p.audio_url },
        );
      }
    }

    if (test.status === 'processing') {
      test.status = 'published';
      await this.testRepo.save(test);
    }

    return { success: true };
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

    // Validate tất cả câu hỏi tồn tại
    const questions = await this.questionRepo.findBy({ id: In(questionIds) });
    if (questions.length !== questionIds.length) {
      throw new BadRequestException('Một hoặc nhiều Question ID không tồn tại');
    }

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
      test.totalQuestions = existing.length + newPivots.length;
      await this.testRepo.save(test);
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

    // Cập nhật totalQuestions
    await this.testRepo.update(id, { totalQuestions: remaining.length });

    return { message: 'Question removed from test', testId: id, questionId };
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
    return this._findOneRaw(id);
  }

  // ──────────────────────────────────────────────
  // DELETE
  // ──────────────────────────────────────────────

  async remove(id: string) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);

    await this.testRepo.softDelete(id);
    return { message: 'Test deleted successfully', id };
  }

  // ──────────────────────────────────────────────
  // PRIVATE HELPERS
  // ──────────────────────────────────────────────

  private _isPrivileged(roles: string[]) {
    return roles.includes('admin') || roles.includes('content_manager');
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
  // TARGETED PRACTICE GENERATION
  // ──────────────────────────────────────────────

  async generateTargeted(dto: GenerateTargetedDto, userId: string) {
    const limit = dto.limit || 20;

    const qb = this.questionRepo
      .createQueryBuilder('q')
      .leftJoinAndSelect('q.part', 'part')
      .where('q.review_status = :status', { status: 'approved' });

    if (dto.topicType === 'grammar' && dto.topicId) {
      qb.innerJoin('q.grammarTopics', 'gt', 'gt.id = :tid', {
        tid: dto.topicId,
      });
    } else if (dto.topicType === 'vocab' && dto.topicId) {
      qb.innerJoin('q.vocabTopics', 'vt', 'vt.id = :tid', { tid: dto.topicId });
    } else if (dto.topicType === 'part' && dto.topicId) {
      qb.andWhere('part.id = :tid', { tid: dto.topicId });
    } else {
      throw new BadRequestException(
        'topicId and topicType (grammar/vocab/part) are required',
      );
    }

    // MỚI (N): bỏ qua câu vừa làm (vd. đã luyện trong 24h qua)
    if (dto.excludeQuestionIds && dto.excludeQuestionIds.length > 0) {
      qb.andWhere('q.id NOT IN (:...excludeIds)', {
        excludeIds: dto.excludeQuestionIds,
      });
    }

    // Do not use qb.orderBy('RANDOM()').take(limit) to avoid Postgres SELECT DISTINCT error
    const allQuestions = await qb.getMany();
    const shuffled = allQuestions.sort(() => 0.5 - Math.random());

    // MỚI (N): ưu tiên đúng độ khó yêu cầu, thiếu câu thì bù độ khó lân cận
    // (easy ↔ medium ↔ hard), còn lại (không rõ độ khó...) xếp cuối cùng.
    let questions: Question[];
    if (dto.difficulty) {
      const priorityOrder = DIFFICULTY_NEIGHBORS[dto.difficulty];
      const buckets = new Map<string, Question[]>(
        priorityOrder.map((d) => [d, []]),
      );
      const others: Question[] = [];
      for (const q of shuffled) {
        const bucket = buckets.get(q.difficulty);
        if (bucket) bucket.push(q);
        else others.push(q);
      }
      const prioritized = priorityOrder
        .flatMap((d) => buckets.get(d) || [])
        .concat(others);
      questions = prioritized.slice(0, limit);
    } else {
      questions = shuffled.slice(0, limit);
    }

    if (questions.length === 0) {
      throw new NotFoundException('Chưa có câu hỏi cho chủ đề này');
    }

    // Determine skill based on parts
    let hasListening = false;
    let hasReading = false;
    for (const q of questions) {
      if ([1, 2, 3, 4].includes(q.part.id)) hasListening = true;
      if ([5, 6, 7].includes(q.part.id)) hasReading = true;
    }
    const skill =
      hasListening && hasReading
        ? 'mixed'
        : hasListening
          ? 'listening'
          : 'reading';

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

    return {
      testId: savedTest.id,
      message: 'Generated targeted test successfully',
    };
  }
}
