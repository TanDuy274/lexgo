import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Test } from './entities/test.entity';
import { Question } from '../questions/entities/question.entity';
import { Choice } from '../questions/entities/choice.entity';
import { Exam } from '../taxonomy/entities/exam.entity';
import { CreateTestDto } from './dto/create-test.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import { TestFilterDto } from './dto/test-filter.dto';
import { paginate } from '../../common/dto/pagination.dto';

@Injectable()
export class UtestsService {
  constructor(
    @InjectRepository(Test)
    private readonly testRepo: Repository<Test>,
    @InjectRepository(Question)
    private readonly questionRepo: Repository<Question>,
    @InjectRepository(Choice)
    private readonly choiceRepo: Repository<Choice>,
    @InjectRepository(Exam)
    private readonly examRepo: Repository<Exam>,
  ) {}

  async create(dto: CreateTestDto, userId: string) {
    // Validate exam exists
    const exam = await this.examRepo.findOne({ where: { id: dto.examId } });
    if (!exam) throw new NotFoundException(`Exam ${dto.examId} not found`);

    let questions: Question[] = [];
    if (dto.questionIds && dto.questionIds.length > 0) {
      questions = await this.questionRepo.findBy({ id: In(dto.questionIds) });
      if (questions.length !== dto.questionIds.length) {
        throw new BadRequestException('Một hoặc nhiều Question ID không tồn tại');
      }
    }

    const test = this.testRepo.create({
      title: dto.title,
      examId: dto.examId,
      type: dto.type,
      durationMinutes: dto.durationMinutes,
      questions,
      totalQuestions: questions.length,
      status: 'draft',
      createdBy: userId,
    });

    return this.testRepo.save(test);
  }

  async findAll(filter: TestFilterDto, userRoles: string[] = []) {
    const { page = 1, limit = 20 } = filter;
    const isPrivileged = userRoles.includes('admin') || userRoles.includes('content_manager');

    const qb = this.testRepo.createQueryBuilder('t');

    // Phân quyền hiển thị status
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
    if (filter.search) {
      qb.andWhere('t.title ILIKE :search', { search: `%${filter.search}%` });
    }

    qb.orderBy('t.created_at', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await qb.getManyAndCount();
    return paginate(data, total, page, limit);
  }

  async findOne(id: string, userRoles: string[] = []) {
    const test = await this.testRepo.findOne({
      where: { id },
      relations: { questions: { part: true, questionType: true, passage: true } },
    });
    if (!test) throw new NotFoundException(`Test ${id} not found`);

    const isPrivileged = userRoles.includes('admin') || userRoles.includes('content_manager');
    if (!isPrivileged && test.status !== 'published') {
      throw new NotFoundException(`Test ${id} not found`);
    }

    // Load choices cho các questions thuộc test
    const questionIds = test.questions.map((q) => q.id);
    const allChoices = questionIds.length
      ? await this.choiceRepo.findBy({ question: In(questionIds) as any })
      : [];

    // Map questions để ẩn/hiện isCorrect tùy theo role
    const mappedQuestions = test.questions.map((q) => {
      const choices = allChoices.filter((c) => (c as any).question_id === q.id || (c.question as any)?.id === q.id);
      return isPrivileged
        ? this._toAdminQuestionDto(q, choices)
        : this._toPublicQuestionDto(q, choices);
    });

    return {
      ...test,
      questions: mappedQuestions,
    };
  }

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
    if (dto.durationMinutes !== undefined) test.durationMinutes = dto.durationMinutes;

    return this.testRepo.save(test);
  }

  async changeStatus(id: string, status: 'draft' | 'published' | 'archived') {
    const test = await this.testRepo.findOne({
      where: { id },
      relations: { questions: true },
    });
    if (!test) throw new NotFoundException(`Test ${id} not found`);

    if (status === 'published') {
      if (!test.questions || test.questions.length === 0) {
        throw new BadRequestException('Không thể publish đề thi rỗng (chưa có câu hỏi).');
      }
    }

    // Luật chuyển đổi trạng thái
    if (test.status === 'published' && status === 'draft') {
      throw new BadRequestException('Không thể đưa đề thi đã publish về lại bản nháp (draft).');
    }
    if (test.status === 'archived') {
      throw new BadRequestException('Đề thi đã lưu trữ (archived) không thể thay đổi trạng thái.');
    }

    test.status = status;
    return this.testRepo.save(test);
  }

  async addQuestions(id: string, questionIds: string[]) {
    const test = await this.testRepo.findOne({
      where: { id },
      relations: { questions: true },
    });
    if (!test) throw new NotFoundException(`Test ${id} not found`);

    const newQuestions = await this.questionRepo.findBy({ id: In(questionIds) });
    if (newQuestions.length !== questionIds.length) {
      throw new BadRequestException('Một hoặc nhiều Question ID không tồn tại');
    }

    // Merge tránh trùng lặp
    const existingIds = new Set(test.questions.map((q) => q.id));
    newQuestions.forEach((q) => {
      if (!existingIds.has(q.id)) {
        test.questions.push(q);
      }
    });

    test.totalQuestions = test.questions.length;
    return this.testRepo.save(test);
  }

  async removeQuestion(id: string, questionId: string) {
    const test = await this.testRepo.findOne({
      where: { id },
      relations: { questions: true },
    });
    if (!test) throw new NotFoundException(`Test ${id} not found`);

    const lengthBefore = test.questions.length;
    test.questions = test.questions.filter((q) => q.id !== questionId);

    if (test.questions.length === lengthBefore) {
      throw new NotFoundException(`Question ${questionId} không có trong đề thi này`);
    }

    test.totalQuestions = test.questions.length;
    return this.testRepo.save(test);
  }

  async remove(id: string) {
    const test = await this.testRepo.findOne({ where: { id } });
    if (!test) throw new NotFoundException(`Test ${id} not found`);

    await this.testRepo.softDelete(id);
    return { message: 'Test deleted successfully', id };
  }

  // ──────────────────────────────────────────────
  // PRIVATE HELPERS
  // ──────────────────────────────────────────────

  private _toPublicQuestionDto(question: Question, choices: Choice[]) {
    return {
      id: question.id,
      content: question.content,
      audioUrl: question.audioUrl,
      difficulty: question.difficulty,
      part: question.part,
      questionType: question.questionType,
      passage: question.passage ?? null,
      choices: choices.map((c) => ({
        id: c.id,
        label: c.label,
        content: c.content,
        // Ẩn isCorrect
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
        isCorrect: c.isCorrect, // Hiện isCorrect
      })),
    };
  }
}

