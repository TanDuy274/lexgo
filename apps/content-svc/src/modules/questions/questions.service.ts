import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Question } from './entities/question.entity';
import { Choice } from './entities/choice.entity';
import { Passage } from './entities/passage.entity';
import { QuestionRevision } from './entities/question-revision.entity';
import { Part } from '../taxonomy/entities/part.entity';
import { QuestionType } from '../taxonomy/entities/question-type.entity';
import { GrammarTopic } from '../taxonomy/entities/grammar-topic.entity';
import { VocabTopic } from '../taxonomy/entities/vocab-topic.entity';
import { QuestionFormat } from '../taxonomy/entities/question-format.entity';
import { CreateQuestionDto } from './dto/create-question.dto';
import { UpdateQuestionDto } from './dto/update-question.dto';
import { QuestionFilterDto } from './dto/question-filter.dto';
import { ReviewQuestionDto } from './dto/review-question.dto';
import { paginate } from '../../common/dto/pagination.dto';

@Injectable()
export class UquestionsService {
  constructor(
    @InjectRepository(Question)
    private readonly questionRepo: Repository<Question>,
    @InjectRepository(Choice)
    private readonly choiceRepo: Repository<Choice>,
    @InjectRepository(Passage)
    private readonly passageRepo: Repository<Passage>,
    @InjectRepository(QuestionRevision)
    private readonly revisionRepo: Repository<QuestionRevision>,
    @InjectRepository(Part)
    private readonly partRepo: Repository<Part>,
    @InjectRepository(QuestionType)
    private readonly questionTypeRepo: Repository<QuestionType>,
    @InjectRepository(GrammarTopic)
    private readonly grammarTopicRepo: Repository<GrammarTopic>,
    @InjectRepository(VocabTopic)
    private readonly vocabTopicRepo: Repository<VocabTopic>,
    @InjectRepository(QuestionFormat)
    private readonly questionFormatRepo: Repository<QuestionFormat>,
    private readonly dataSource: DataSource,
  ) {}

  // ──────────────────────────────────────────────
  // CREATE — nested Question + Choices trong 1 transaction
  // ──────────────────────────────────────────────
  async create(dto: CreateQuestionDto, userId: string) {
    // Validate: đúng 1 choice isCorrect=true
    const correctCount = dto.choices.filter((c) => c.isCorrect).length;
    if (correctCount !== 1) {
      throw new BadRequestException('Phải có đúng 1 đáp án đúng (isCorrect: true).');
    }

    return this.dataSource.transaction(async (em) => {
      // Resolve relations
      const part = await em.findOne(Part, { where: { id: dto.partId } });
      if (!part) throw new NotFoundException(`Part ${dto.partId} not found`);

      const questionType = await em.findOne(QuestionType, { where: { id: dto.questionTypeId } });
      if (!questionType) throw new NotFoundException(`QuestionType ${dto.questionTypeId} not found`);

      const passage = dto.passageId
        ? await em.findOne(Passage, { where: { id: dto.passageId } })
        : null;

      const grammarTopics = dto.grammarTopicIds?.length
        ? await em.findBy(GrammarTopic, { id: In(dto.grammarTopicIds) })
        : [];
      const vocabTopics = dto.vocabTopicIds?.length
        ? await em.findBy(VocabTopic, { id: In(dto.vocabTopicIds) })
        : [];
      const questionFormats = dto.questionFormatIds?.length
        ? await em.findBy(QuestionFormat, { id: In(dto.questionFormatIds) })
        : [];

      // Save Question
      const question = em.create(Question, {
        content: dto.content,
        part,
        questionType,
        passage: passage ?? undefined,
        audioUrl: dto.audioUrl,
        difficulty: dto.difficulty,
        explanation: dto.explanation,
        currentVersionNo: 1,
        reviewStatus: 'pending',
        isAiGenerated: false,
        grammarTopics,
        vocabTopics,
        questionFormats,
      });
      await em.save(question);

      // Save Choices
      const choices = dto.choices.map((c) =>
        em.create(Choice, { label: c.label, content: c.content, isCorrect: c.isCorrect, question }),
      );
      await em.save(choices);

      // Save initial Revision (version 1)
      await em.save(QuestionRevision, {
        question,
        versionNo: 1,
        content: dto.content,
        audioUrl: dto.audioUrl,
        explanation: dto.explanation,
        choicesSnapshot: dto.choices,
        createdBy: userId,
      });

      return this._findOneWithRelations(question.id, em);
    });
  }

  // ──────────────────────────────────────────────
  // FIND ALL — với filter + pagination + role-based visibility
  // ──────────────────────────────────────────────
  async findAll(filter: QuestionFilterDto, userRoles: string[] = []) {
    const { page = 1, limit = 20 } = filter;
    const isPrivileged = userRoles.includes('admin') || userRoles.includes('content_manager');

    const qb = this.questionRepo
      .createQueryBuilder('q')
      .leftJoinAndSelect('q.part', 'part')
      .leftJoinAndSelect('q.questionType', 'questionType')
      .leftJoinAndSelect('q.passage', 'passage')
      .leftJoinAndSelect('q.grammarTopics', 'grammarTopics')
      .leftJoinAndSelect('q.vocabTopics', 'vocabTopics')
      .leftJoinAndSelect('q.questionFormats', 'questionFormats');

    // Student chỉ thấy câu hỏi approved
    if (!isPrivileged) {
      qb.andWhere('q.review_status = :status', { status: 'approved' });
    } else if (filter.reviewStatus) {
      qb.andWhere('q.review_status = :status', { status: filter.reviewStatus });
    }

    if (filter.partId) qb.andWhere('part.id = :partId', { partId: filter.partId });
    if (filter.questionTypeId) qb.andWhere('questionType.id = :qtId', { qtId: filter.questionTypeId });
    if (filter.difficulty) qb.andWhere('q.difficulty = :difficulty', { difficulty: filter.difficulty });
    if (filter.isAiGenerated !== undefined) qb.andWhere('q.is_ai_generated = :aiGen', { aiGen: filter.isAiGenerated });
    if (filter.search) qb.andWhere('q.content ILIKE :search', { search: `%${filter.search}%` });

    qb.orderBy('q.created_at', 'DESC').skip((page - 1) * limit).take(limit);

    const [questions, total] = await qb.getManyAndCount();

    // Lấy choices riêng (không join trong list để tránh N+1)
    const qIds = questions.map((q) => q.id);
    const allChoices = qIds.length
      ? await this.choiceRepo.find({ 
          where: { question: { id: In(qIds) } },
          relations: { question: true }
        })
      : [];

    const data = questions.map((q) => {
      const choices = allChoices.filter((c) => (c as any).question_id === q.id || (c.question as any)?.id === q.id);
      return isPrivileged ? this._toAdminDto(q, choices) : this._toPublicDto(q, choices);
    });

    return paginate(data, total, page, limit);
  }

  // ──────────────────────────────────────────────
  // FIND ONE
  // ──────────────────────────────────────────────
  async findOne(id: string, userRoles: string[] = []) {
    const question = await this._findOneWithRelations(id);
    const isPrivileged = userRoles.includes('admin') || userRoles.includes('content_manager');

    const choices = await this.choiceRepo.find({ where: { question: { id } } });

    return isPrivileged
      ? this._toAdminDto(question, choices)
      : this._toPublicDto(question, choices);
  }

  // ──────────────────────────────────────────────
  // UPDATE — với auto-versioning khi content thay đổi
  // ──────────────────────────────────────────────
  async update(id: string, dto: UpdateQuestionDto, userId: string) {
    if (dto.choices !== undefined) {
      const correctCount = dto.choices.filter((c) => c.isCorrect).length;
      if (correctCount !== 1) {
        throw new BadRequestException('Phải có đúng 1 đáp án đúng (isCorrect: true).');
      }
    }

    return this.dataSource.transaction(async (em) => {
      const question = await em.findOneOrFail(Question, { where: { id } });
      const currentChoices = await em.findBy(Choice, { question: { id } } as any);

      const contentChanged =
        dto.content !== undefined || dto.choices !== undefined ||
        dto.explanation !== undefined || dto.audioUrl !== undefined;

      if (contentChanged) {
        question.currentVersionNo += 1;
      }

      // Update scalar fields
      if (dto.content !== undefined) question.content = dto.content;
      if (dto.audioUrl !== undefined) question.audioUrl = dto.audioUrl;
      if (dto.difficulty !== undefined) question.difficulty = dto.difficulty;
      if (dto.explanation !== undefined) question.explanation = dto.explanation;
      
      if (dto.passageId !== undefined) {
        question.passage = dto.passageId
          ? await em.findOne(Passage, { where: { id: dto.passageId } })
          : null;
      }

      if (dto.partId !== undefined) {
        question.part = await em.findOneOrFail(Part, { where: { id: dto.partId } });
      }

      if (dto.questionTypeId !== undefined) {
        question.questionType = await em.findOneOrFail(QuestionType, { where: { id: dto.questionTypeId } });
      }

      // Update many-to-many relations
      if (dto.grammarTopicIds !== undefined) {
        question.grammarTopics = dto.grammarTopicIds.length
          ? await em.findBy(GrammarTopic, { id: In(dto.grammarTopicIds) })
          : [];
      }
      if (dto.vocabTopicIds !== undefined) {
        question.vocabTopics = dto.vocabTopicIds.length
          ? await em.findBy(VocabTopic, { id: In(dto.vocabTopicIds) })
          : [];
      }
      if (dto.questionFormatIds !== undefined) {
        question.questionFormats = dto.questionFormatIds.length
          ? await em.findBy(QuestionFormat, { id: In(dto.questionFormatIds) })
          : [];
      }

      await em.save(question);

      let finalChoices = currentChoices;
      // Cập nhật Choices nếu có
      if (dto.choices !== undefined) {
        await em.delete(Choice, { question: { id } });
        const newChoices = dto.choices.map((c) =>
          em.create(Choice, { ...c, question }),
        );
        finalChoices = await em.save(newChoices);
      }

      // Save revision for the new version
      if (contentChanged) {
        await em.save(QuestionRevision, {
          question,
          versionNo: question.currentVersionNo,
          content: question.content,
          audioUrl: question.audioUrl,
          explanation: question.explanation,
          choicesSnapshot: finalChoices.map((c) => ({
            label: c.label, content: c.content, isCorrect: c.isCorrect,
          })),
          createdBy: userId,
        });
      }

      return this._findOneWithRelations(id, em);
    });
  }

  // ──────────────────────────────────────────────
  // REVIEW — chỉ admin
  // ──────────────────────────────────────────────
  async review(id: string, dto: ReviewQuestionDto, reviewerId: string) {
    const question = await this._findOneWithRelations(id);
    question.reviewStatus = dto.status;
    question.reviewedBy = reviewerId;
    await this.questionRepo.save(question);
    return { id, status: dto.status, reviewedBy: reviewerId };
  }

  // ──────────────────────────────────────────────
  // SOFT DELETE
  // ──────────────────────────────────────────────
  async remove(id: string) {
    await this.questionRepo.findOneOrFail({ where: { id } });
    await this.questionRepo.softDelete(id);
    return { message: 'Question deleted successfully', id };
  }

  // ──────────────────────────────────────────────
  // REVISIONS
  // ──────────────────────────────────────────────
  async findRevisions(id: string) {
    await this.questionRepo.findOneOrFail({ where: { id } });
    return this.revisionRepo.find({
      where: { question: { id } },
      order: { versionNo: 'DESC' },
    });
  }

  // ──────────────────────────────────────────────
  // PRIVATE HELPERS
  // ──────────────────────────────────────────────

  private async _findOneWithRelations(id: string, manager?: any): Promise<Question> {
    const query = {
      where: { id },
      relations: {
        part: true,
        questionType: true,
        passage: { part: true, type: true },
        grammarTopics: true,
        vocabTopics: true,
        questionFormats: true,
      },
    };
    const question = manager 
      ? await manager.findOne(Question, query)
      : await this.questionRepo.findOne(query);
      
    if (!question) throw new NotFoundException(`Question ${id} not found`);
    return question;
  }

  /** Public DTO — ẨN isCorrect hoàn toàn */
  private _toPublicDto(question: Question, choices: Choice[]) {
    return {
      id: question.id,
      content: question.content,
      audioUrl: question.audioUrl,
      difficulty: question.difficulty,
      part: question.part,
      questionType: question.questionType,
      passage: question.passage ?? null,
      grammarTopics: question.grammarTopics ?? [],
      vocabTopics: question.vocabTopics ?? [],
      questionFormats: question.questionFormats ?? [],
      choices: choices.map((c) => ({
        id: c.id,
        label: c.label,
        content: c.content,
        // isCorrect KHÔNG có ở đây
      })),
      createdAt: question.createdAt,
    };
  }

  /** Admin DTO — có đầy đủ thông tin bao gồm isCorrect và review metadata */
  private _toAdminDto(question: Question, choices: Choice[]) {
    return {
      ...this._toPublicDto(question, choices),
      explanation: question.explanation,
      reviewStatus: question.reviewStatus,
      reviewedBy: question.reviewedBy,
      isAiGenerated: question.isAiGenerated,
      currentVersionNo: question.currentVersionNo,
      choices: choices.map((c) => ({
        id: c.id,
        label: c.label,
        content: c.content,
        isCorrect: c.isCorrect, // có ở đây
      })),
    };
  }
}
