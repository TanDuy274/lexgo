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
import { BatchCreateQuestionDto } from './dto/batch-create-question.dto';
import { ApplyLabelsDto } from './dto/apply-labels.dto';
import { PassageType } from '../taxonomy/entities/passage-type.entity';
import { paginate } from '../../common/dto/pagination.dto';
import { approvalIssues, choiceIssues } from './question-rules';

/**
 * Câu "thiếu nhãn": chưa có độ khó, hoặc Part 5/6 chưa có chủ đề ngữ pháp lẫn chủ đề từ vựng.
 * Dùng alias `q` (questions) và `part` (parts). Xem docs/nghiep_vu_admin.md (BR-04).
 */
const MISSING_TOPIC_SQL = `part.code IN ('P5', 'P6')
  AND NOT EXISTS (SELECT 1 FROM content_svc.question_grammar_topics g WHERE g.question_id = q.id)
  AND NOT EXISTS (SELECT 1 FROM content_svc.question_vocab_topics v WHERE v.question_id = q.id)`;
const MISSING_LABELS_SQL = `(q.difficulty IS NULL OR (${MISSING_TOPIC_SQL}))`;
const MISSING_EXPLANATION_SQL = `COALESCE(q.explanation, '') = ''`;

@Injectable()
export class QuestionsService {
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
    @InjectRepository(PassageType)
    private readonly passageTypeRepo: Repository<PassageType>,
    private readonly dataSource: DataSource,
  ) {}

  // ──────────────────────────────────────────────
  // CREATE — nested Question + Choices trong 1 transaction
  // ──────────────────────────────────────────────
  async create(dto: CreateQuestionDto, userId: string) {
    return this.dataSource.transaction(async (em) => {
      const taxonomies = await this._resolveTaxonomies(dto, em);
      this._assertChoices(taxonomies.part?.code, dto.choices);

      // Save Question
      const question = em.create(Question, {
        content: dto.content,
        audioUrl: dto.audioUrl,
        imageUrl: dto.imageUrl,
        difficulty: dto.difficulty,
        translation: dto.translation,
        explanation: dto.explanation,
        currentVersionNo: 1,
        reviewStatus: 'pending',
        isAiGenerated: false,
        ...taxonomies,
      });
      await em.save(question);

      // Save Choices
      const choices = await this._syncChoices(question, dto.choices, em);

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

      const savedQuestion = await this._findOneWithRelations(question.id, em);
      return this._toAdminDto(savedQuestion, choices);
    });
  }

  async batchCreate(dto: BatchCreateQuestionDto, requestedBy?: string) {
    const created: { id: string }[] = [];
    const failed: { index: number; error: string }[] = [];

    // Map: passageGroupKey → Passage entity đã tạo
    // Dùng để share passage giữa các câu hỏi cùng nhóm (P6/P7/P3/P4)
    const passageCache = new Map<string, Passage>();

    for (let i = 0; i < dto.questions.length; i++) {
      const item = dto.questions[i];
      try {
        const result = await this.dataSource.transaction(async (em) => {
          // 1. Xử lý passage
          let passage: Passage | null = null;

          if (item.passageId) {
            // Đã có passage_id sẵn → tìm trong DB
            passage = await em.findOne(Passage, {
              where: { id: item.passageId },
            });
          } else if (item.passage) {
            const groupKey = item.passageGroupKey;

            // Kiểm tra cache: nếu cùng groupKey đã tạo passage rồi thì reuse
            if (groupKey && passageCache.has(groupKey)) {
              passage = passageCache.get(groupKey)!;
            } else {
              // Tạo passage mới
              const pData = item.passage;
              const passageType = pData.typeId
                ? await em.findOne(PassageType, { where: { id: pData.typeId } })
                : null;
              const partForPassage = await em.findOne(Part, {
                where: { id: item.partId },
              });
              const newPassage = em.create(Passage);
              newPassage.content = pData.content ?? (undefined as any);
              newPassage.format = pData.format ?? (undefined as any);
              newPassage.transcript = pData.transcript ?? (undefined as any);
              newPassage.translation = pData.translation ?? (undefined as any);
              newPassage.audioUrl = pData.audioUrl ?? (undefined as any);
              newPassage.imageUrl = pData.imageUrl ?? (undefined as any);
              if (partForPassage) newPassage.part = partForPassage;
              if (passageType) newPassage.type = passageType;
              passage = await em.save(newPassage);
              // Cache lại nếu có groupKey
              if (groupKey) {
                passageCache.set(groupKey, passage);
              }
            }
          }

          // 2. Resolve taxonomy
          const part = await em.findOne(Part, { where: { id: item.partId } });
          if (!part) throw new Error(`Part ${item.partId} not found`);
          const questionType = await em.findOne(QuestionType, {
            where: { id: item.questionTypeId },
          });
          if (!questionType)
            throw new Error(`QuestionType ${item.questionTypeId} not found`);

          const grammarTopics = item.grammarTopicIds?.length
            ? await em.findBy(GrammarTopic, { id: In(item.grammarTopicIds) })
            : [];
          const vocabTopics = item.vocabTopicIds?.length
            ? await em.findBy(VocabTopic, { id: In(item.vocabTopicIds) })
            : [];
          const questionFormats = item.questionFormatIds?.length
            ? await em.findBy(QuestionFormat, {
                id: In(item.questionFormatIds),
              })
            : [];

          // 3. Tạo Question
          const question = em.create(Question);
          question.content = item.content;
          if (item.audioUrl) question.audioUrl = item.audioUrl;
          if (item.imageUrl) question.imageUrl = item.imageUrl;
          question.difficulty = item.difficulty as any;
          question.explanation = item.explanation as any;
          question.translation = item.translation as any;
          question.currentVersionNo = 1;
          question.isAiGenerated = true;
          question.reviewStatus = 'pending' as any;
          question.part = part;
          question.questionType = questionType;
          if (passage) question.passage = passage;
          question.grammarTopics = grammarTopics;
          question.vocabTopics = vocabTopics;
          question.questionFormats = questionFormats;
          await em.save(question);

          // 4. Tạo Choices
          const choices = item.choices.map((c) =>
            em.create(Choice, { ...c, question }),
          );
          await em.save(choices);

          // 5. Tạo initial Revision (version 1)
          await em.save(QuestionRevision, {
            question,
            versionNo: 1,
            content: item.content,
            explanation: item.explanation ?? undefined,
            choicesSnapshot: item.choices,
            createdBy: requestedBy ?? undefined,
          });

          return { id: question.id };
        });
        created.push(result);
      } catch (err: any) {
        failed.push({ index: i, error: err?.message ?? String(err) });
      }
    }

    return { created, failed, total: dto.questions.length };
  }

  // ──────────────────────────────────────────────
  // FIND ALL — với filter + pagination + role-based visibility
  // ──────────────────────────────────────────────
  async findAll(filter: QuestionFilterDto, userRoles: string[] = []) {
    const { page = 1, limit = 20 } = filter;
    const isPrivileged =
      userRoles.includes('admin') || userRoles.includes('content_manager');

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

    if (filter.partId)
      qb.andWhere('part.id = :partId', { partId: filter.partId });
    if (filter.questionTypeId)
      qb.andWhere('questionType.id = :qtId', { qtId: filter.questionTypeId });
    if (filter.grammarTopicId)
      qb.andWhere('grammarTopics.id = :grammarTopicId', {
        grammarTopicId: filter.grammarTopicId,
      });
    if (filter.vocabTopicId)
      qb.andWhere('vocabTopics.id = :vocabTopicId', {
        vocabTopicId: filter.vocabTopicId,
      });
    if (filter.difficulty)
      qb.andWhere('q.difficulty = :difficulty', {
        difficulty: filter.difficulty,
      });
    if (filter.isAiGenerated !== undefined)
      qb.andWhere('q.is_ai_generated = :aiGen', {
        aiGen: filter.isAiGenerated,
      });
    if (filter.search)
      qb.andWhere('q.content ILIKE :search', { search: `%${filter.search}%` });
    if (filter.skill)
      qb.andWhere('part.skill = :skill', { skill: filter.skill });
    if (filter.missing === 'labels') qb.andWhere(MISSING_LABELS_SQL);
    if (filter.missing === 'explanation') qb.andWhere(MISSING_EXPLANATION_SQL);

    qb.orderBy('q.created_at', 'DESC')
      .addOrderBy('q.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);

    const [questions, total] = await qb.getManyAndCount();

    // Lấy choices riêng (không join trong list để tránh N+1)
    const qIds = questions.map((q) => q.id);
    const allChoices = qIds.length
      ? await this.choiceRepo.find({
          where: { question: { id: In(qIds) } },
          relations: { question: true },
        })
      : [];

    const data = questions.map((q) => {
      const choices = allChoices.filter(
        (c) =>
          (c as any).question_id === q.id || (c.question as any)?.id === q.id,
      );
      return isPrivileged
        ? this._toAdminDto(q, choices)
        : this._toPublicDto(q, choices);
    });

    return paginate(data, total, page, limit);
  }

  // ──────────────────────────────────────────────
  // FIND ONE
  // ──────────────────────────────────────────────
  async findOne(id: string, userRoles: string[] = []) {
    const question = await this._findOneWithRelations(id);
    const isPrivileged =
      userRoles.includes('admin') || userRoles.includes('content_manager');

    const choices = await this.choiceRepo.find({ where: { question: { id } } });

    return isPrivileged
      ? this._toAdminDto(question, choices)
      : this._toPublicDto(question, choices);
  }

  // ──────────────────────────────────────────────
  // UPDATE — với auto-versioning khi content thay đổi
  // ──────────────────────────────────────────────
  async update(id: string, dto: UpdateQuestionDto, userId: string) {
    return this.dataSource.transaction(async (em) => {
      const question = await em.findOneOrFail(Question, {
        where: { id },
        relations: { part: true },
      });
      const currentChoices = await em.findBy(Choice, {
        question: { id },
      } as any);

      if (dto.choices !== undefined) {
        const partCode =
          dto.partId !== undefined
            ? (await em.findOne(Part, { where: { id: dto.partId } }))?.code
            : question.part?.code;
        this._assertChoices(partCode, dto.choices);
        // Câu đã nằm trong đề publish → không đổi đáp án đúng (sẽ làm sai kết quả bài đã nộp)
        const oldCorrect = currentChoices.find((c) => c.isCorrect)?.label;
        const newCorrect = dto.choices.find((c) => c.isCorrect)?.label;
        if (
          oldCorrect !== newCorrect &&
          (await this._publishedTestCount(id)) > 0
        ) {
          throw new BadRequestException(
            'Câu này đang nằm trong đề đã publish, không thể đổi đáp án đúng.',
          );
        }
      }

      const contentChanged =
        dto.content !== undefined ||
        dto.choices !== undefined ||
        dto.explanation !== undefined ||
        dto.audioUrl !== undefined ||
        dto.imageUrl !== undefined ||
        dto.translation !== undefined;

      if (contentChanged) question.currentVersionNo += 1;

      // Update scalar fields
      if (dto.content !== undefined) question.content = dto.content;
      if (dto.audioUrl !== undefined) question.audioUrl = dto.audioUrl;
      if (dto.imageUrl !== undefined) question.imageUrl = dto.imageUrl;
      if (dto.difficulty !== undefined) question.difficulty = dto.difficulty;
      if (dto.translation !== undefined) question.translation = dto.translation;
      if (dto.explanation !== undefined) question.explanation = dto.explanation;

      // Update Taxonomies
      const taxonomies = await this._resolveTaxonomies(dto, em);
      Object.assign(question, taxonomies);

      await em.save(question);

      let finalChoices = currentChoices;
      if (dto.choices !== undefined) {
        finalChoices = await this._syncChoices(question, dto.choices, em);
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
            label: c.label,
            content: c.content,
            isCorrect: c.isCorrect,
          })),
          createdBy: userId,
        });
      }

      const updatedQuestion = await this._findOneWithRelations(id, em);
      const updatedChoices = await em.findBy(Choice, {
        question: { id },
      } as any);
      return this._toAdminDto(updatedQuestion, updatedChoices);
    });
  }

  // ──────────────────────────────────────────────
  // REVIEW — chỉ admin
  // ──────────────────────────────────────────────
  async review(id: string, dto: ReviewQuestionDto, reviewerId: string) {
    const question = await this._findOneWithRelations(id);
    if (dto.status === 'approved') {
      const choices = await this.choiceRepo.find({
        where: { question: { id } },
      });
      const issues = approvalIssues(question, choices);
      if (issues.length > 0) {
        throw new BadRequestException({
          message: 'Câu hỏi chưa đủ điều kiện duyệt.',
          issues,
        });
      }
    }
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
    const inPublished = await this._publishedTestCount(id);
    if (inPublished > 0) {
      throw new BadRequestException(
        `Câu này đang nằm trong ${inPublished} đề đã publish, không thể xóa. Muốn xóa thì lưu trữ các đề đó trước.`,
      );
    }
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
  // AI EXPLANATION
  // ──────────────────────────────────────────────
  async explainQuestion(id: string) {
    const question = await this._findOneWithRelations(id);
    // Ưu tiên giải thích đã được admin duyệt, sau đó mới tới bản AI đã cache
    if (question.explanation?.trim()) {
      return { explanation: question.explanation };
    }
    if (question.aiExplanation) {
      return { explanation: question.aiExplanation };
    }

    const choices = await this.choiceRepo.find({ where: { question: { id } } });

    // Call ai-svc
    const aiSvcUrl = process.env.AI_SVC_URL || 'http://ai-svc:8000';
    try {
      const response = await fetch(`${aiSvcUrl}/explain-question`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question_content: question.content,
          choices: choices.map((c) => ({
            label: c.label,
            content: c.content,
            isCorrect: c.isCorrect,
          })),
        }),
      });

      if (!response.ok) {
        throw new Error(`AI Service returned ${response.status}`);
      }

      const data = await response.json();
      question.aiExplanation = data.ai_explanation;
      await this.questionRepo.save(question);

      return { explanation: question.aiExplanation };
    } catch (error: any) {
      throw new BadRequestException(
        'Failed to generate AI explanation: ' + error.message,
      );
    }
  }

  // ──────────────────────────────────────────────
  // STATS — số liệu cho ngân hàng câu hỏi (admin)
  // ──────────────────────────────────────────────
  async stats() {
    const [row] = await this.dataSource.query(`
      SELECT count(*)::int                                            AS total,
             count(*) FILTER (WHERE ${MISSING_LABELS_SQL})::int       AS missing_labels,
             count(*) FILTER (WHERE q.difficulty IS NULL)::int        AS missing_difficulty,
             count(*) FILTER (WHERE ${MISSING_TOPIC_SQL})::int        AS missing_topic,
             count(*) FILTER (WHERE ${MISSING_EXPLANATION_SQL})::int  AS missing_explanation,
             count(*) FILTER (WHERE q.review_status = 'pending')::int AS pending,
             count(*) FILTER (WHERE q.is_ai_generated)::int           AS ai_generated
      FROM content_svc.questions q
      LEFT JOIN content_svc.parts part ON part.id = q.part_id
      WHERE q.deleted_at IS NULL`);
    return {
      total: row.total,
      labeled: row.total - row.missing_labels,
      missingLabels: row.missing_labels,
      missingDifficulty: row.missing_difficulty,
      missingTopic: row.missing_topic,
      missingExplanation: row.missing_explanation,
      pending: row.pending,
      aiGenerated: row.ai_generated,
    };
  }

  // ──────────────────────────────────────────────
  // INTERNAL — ai-svc gắn nhãn (x-internal-secret)
  // ──────────────────────────────────────────────

  /** Câu cần gắn nhãn, kèm đủ ngữ cảnh cho AI (đáp án, đoạn văn, nhãn hiện có). */
  async findForTagging(opts: { ids?: string[]; limit?: number }) {
    const qb = this.questionRepo
      .createQueryBuilder('q')
      .leftJoinAndSelect('q.part', 'part')
      .leftJoinAndSelect('q.passage', 'passage')
      .leftJoinAndSelect('q.choices', 'choices')
      .leftJoinAndSelect('q.grammarTopics', 'grammarTopics')
      .leftJoinAndSelect('q.vocabTopics', 'vocabTopics')
      .leftJoinAndSelect('q.questionFormats', 'questionFormats');
    if (opts.ids?.length) qb.where('q.id IN (:...ids)', { ids: opts.ids });
    else qb.where(MISSING_LABELS_SQL);
    qb.orderBy('part.code', 'ASC').addOrderBy('q.created_at', 'ASC');
    if (!opts.ids?.length) qb.take(Math.min(opts.limit ?? 500, 500));
    const rows = await qb.getMany();
    return rows.map((q) => ({
      id: q.id,
      partCode: q.part?.code ?? null,
      content: q.content,
      passage: q.passage?.content ? q.passage.content.slice(0, 1500) : null,
      choices: (q.choices ?? [])
        .map((c: any) => ({
          label: c.label,
          content: c.content,
          isCorrect: c.isCorrect,
        }))
        .sort((a, b) => String(a.label).localeCompare(String(b.label))),
      difficulty: q.difficulty ?? null,
      grammarTopicIds: (q.grammarTopics ?? []).map((t) => t.id),
      vocabTopicIds: (q.vocabTopics ?? []).map((t) => t.id),
      questionFormatIds: (q.questionFormats ?? []).map((t) => t.id),
    }));
  }

  /** Ghi nhãn (không tạo phiên bản mới vì nội dung không đổi). */
  async applyLabels(id: string, dto: ApplyLabelsDto) {
    return this.dataSource.transaction(async (em) => {
      const question = await em.findOne(Question, {
        where: { id },
        relations: {
          grammarTopics: true,
          vocabTopics: true,
          questionFormats: true,
        },
      });
      if (!question)
        throw new NotFoundException(`Không tìm thấy câu hỏi ${id}`);
      if (dto.difficulty !== undefined) question.difficulty = dto.difficulty;
      Object.assign(question, await this._resolveTaxonomies(dto as any, em));
      await em.save(question);
      return {
        id,
        difficulty: question.difficulty,
        grammarTopicIds: question.grammarTopics.map((t) => t.id),
        vocabTopicIds: question.vocabTopics.map((t) => t.id),
        questionFormatIds: question.questionFormats.map((t) => t.id),
      };
    });
  }

  // ──────────────────────────────────────────────
  // PRIVATE HELPERS
  // ──────────────────────────────────────────────

  private _assertChoices(
    partCode: string | undefined,
    choices: { isCorrect?: boolean }[],
  ) {
    const issues = choiceIssues(partCode, choices);
    if (issues.length > 0)
      throw new BadRequestException({ message: issues[0], issues });
  }

  /** Số đề đã publish đang chứa câu này. */
  private async _publishedTestCount(questionId: string): Promise<number> {
    const [row] = await this.dataSource.query(
      `SELECT count(DISTINCT t.id)::int AS n
       FROM content_svc.test_questions tq
       JOIN content_svc.tests t ON t.id = tq.test_id
       WHERE tq.question_id = $1 AND t.status = 'published' AND t.deleted_at IS NULL`,
      [questionId],
    );
    return row?.n ?? 0;
  }

  private async _resolveTaxonomies(
    dto: Partial<CreateQuestionDto | UpdateQuestionDto>,
    em: any,
  ) {
    const taxonomies: any = {};

    if (dto.partId !== undefined) {
      taxonomies.part = await em.findOneOrFail(Part, {
        where: { id: dto.partId },
      });
    }
    if (dto.questionTypeId !== undefined) {
      taxonomies.questionType = await em.findOneOrFail(QuestionType, {
        where: { id: dto.questionTypeId },
      });
    }
    if (dto.passageId !== undefined) {
      taxonomies.passage = dto.passageId
        ? await em.findOne(Passage, { where: { id: dto.passageId } })
        : null;
    }
    if (dto.grammarTopicIds !== undefined) {
      taxonomies.grammarTopics = dto.grammarTopicIds.length
        ? await em.findBy(GrammarTopic, { id: In(dto.grammarTopicIds) })
        : [];
    }
    if (dto.vocabTopicIds !== undefined) {
      taxonomies.vocabTopics = dto.vocabTopicIds.length
        ? await em.findBy(VocabTopic, { id: In(dto.vocabTopicIds) })
        : [];
    }
    if (dto.questionFormatIds !== undefined) {
      taxonomies.questionFormats = dto.questionFormatIds.length
        ? await em.findBy(QuestionFormat, { id: In(dto.questionFormatIds) })
        : [];
    }

    return taxonomies;
  }

  private async _syncChoices(question: Question, choicesDto: any[], em: any) {
    if (question.id) {
      await em.delete(Choice, { question: { id: question.id } });
    }
    const newChoices = choicesDto.map((c) =>
      em.create(Choice, { ...c, question }),
    );
    return em.save(newChoices);
  }

  private async _findOneWithRelations(
    id: string,
    manager?: any,
  ): Promise<Question> {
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
      translation: question.translation,
      audioUrl: question.audioUrl,
      imageUrl: question.imageUrl,
      difficulty: question.difficulty,
      aiExplanation: question.aiExplanation,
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
      // Lý do chưa duyệt được (rỗng = đủ điều kiện). Admin hiện thành cờ "thiếu".
      issues: approvalIssues(question, choices),
      choices: choices.map((c) => ({
        id: c.id,
        label: c.label,
        content: c.content,
        isCorrect: c.isCorrect, // có ở đây
      })),
    };
  }
}
