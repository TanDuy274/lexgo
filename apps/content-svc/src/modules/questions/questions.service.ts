import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  In,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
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
import {
  SetEmbeddingsDto,
  SimilarQuestionsDto,
} from './dto/question-embedding.dto';
import { PassageType } from '../taxonomy/entities/passage-type.entity';
import { nextItemCode } from './item-code';
import { part2FormatCodes } from './listening-formats';
import { paginate } from '../../common/dto/pagination.dto';
import {
  approvalIssues,
  choiceIssues,
  contentIssues,
  groupStructureIssues,
  structureIssues,
} from './question-rules';
import { GroupQuestionDto, SaveGroupDto } from './dto/save-group.dto';
import { CheckDraftDto } from './dto/check-draft.dto';
import {
  inMeasurementSql,
  inPracticeTestSql,
  POOL_LABELS,
  requiredPoolSql,
  type QuestionPool,
} from '../tests/question-pool';
import { internalSecret } from '../../common/internal-call';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Câu "thiếu nhãn": chưa có độ khó, hoặc Part 5/6 chưa có chủ đề ngữ pháp lẫn chủ đề từ vựng.
 * Dùng alias `q` (questions) và `part` (parts). Xem docs/pham_vi_admin.md §3.1.
 */
const MISSING_TOPIC_SQL = `part.code IN ('P5', 'P6')
  AND NOT EXISTS (SELECT 1 FROM content_svc.question_grammar_topics g WHERE g.question_id = q.id)
  AND NOT EXISTS (SELECT 1 FROM content_svc.question_vocab_topics v WHERE v.question_id = q.id)`;
export const MISSING_LABELS_SQL = `(q.difficulty IS NULL OR (${MISSING_TOPIC_SQL}))`;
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
      if (taxonomies.part?.code === 'P2')
        taxonomies.questionFormats = await this._part2Formats(
          em,
          dto.content,
          taxonomies.questionFormats ?? [],
        );
      // Câu lẻ có mã riêng; câu thuộc nhóm dùng mã của nhóm
      const code =
        !taxonomies.passage && taxonomies.part
          ? await nextItemCode(em, taxonomies.part.code)
          : null;

      if (!taxonomies.questionType)
        taxonomies.questionType = await this._defaultQuestionType(
          em,
          !!taxonomies.passage,
        );
      if (dto.submit) {
        const issues = structureIssues(
          { ...dto, part: taxonomies.part, passage: taxonomies.passage },
          dto.choices,
        );
        if (issues.length)
          throw new BadRequestException({
            message: 'Câu hỏi chưa đủ điều kiện gửi duyệt.',
            issues,
          });
      }

      // Save Question
      const question = em.create(Question, {
        source: 'manual',
        code,
        content: dto.content,
        audioUrl: dto.audioUrl,
        imageUrl: dto.imageUrl,
        imageCredit: dto.imageUrl ? (dto.imageCredit ?? null) : null,
        difficulty: dto.difficulty,
        translation: dto.translation,
        explanation: dto.explanation,
        currentVersionNo: 1,
        reviewStatus: dto.submit ? 'pending' : 'draft',
        isAiGenerated: false,
        createdBy: userId ?? null,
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

  /**
   * Lưu câu AI sinh (ai-svc job_consumer), docs/api-contracts/ai-generation.md.
   * Đơn vị lưu = 1 câu lẻ hoặc cả nhóm câu (cùng passageGroupKey): chạy cùng bộ kiểm tra như soạn tay
   * (chuẩn đề §5) cho cả đơn vị; vi phạm thì không lưu đơn vị đó và trả lý do. Mỗi đơn vị một transaction.
   */
  async batchCreate(dto: BatchCreateQuestionDto, requestedBy?: string) {
    const created: { id: string; index: number }[] = [];
    const failed: { index: number; error: string; reasons?: string[] }[] = [];
    const createdBy = dto.createdBy ?? requestedBy ?? null;

    const units: number[][] = [];
    const byKey = new Map<string, number[]>();
    dto.questions.forEach((item, i) => {
      const key =
        item.passageGroupKey ??
        (item.passageId ? `passage:${item.passageId}` : null);
      if (!key) return units.push([i]);
      if (!byKey.has(key)) {
        byKey.set(key, []);
        units.push(byKey.get(key)!);
      }
      byKey.get(key)!.push(i);
    });

    const parts = new Map(
      (await this.dataSource.getRepository(Part).find()).map((p) => [p.id, p]),
    );
    const formatIds = [
      ...new Set(dto.questions.flatMap((q) => q.questionFormatIds ?? [])),
    ];
    const formatCode = new Map(
      formatIds.length
        ? (
            await this.dataSource
              .getRepository(QuestionFormat)
              .findBy({ id: In(formatIds) })
          ).map((f) => [f.id, f.code])
        : [],
    );

    for (const indexes of units) {
      const items = indexes.map((i) => dto.questions[i]);
      const part = parts.get(items[0].partId);
      const issues = part
        ? this._batchUnitIssues(part.code, items, formatCode)
        : [`Không có Part ${items[0].partId}.`];
      if (issues.length) {
        for (const index of indexes)
          failed.push({ index, error: issues.join(' '), reasons: issues });
        continue;
      }
      try {
        const ids = await this.dataSource.transaction((em) =>
          this._saveBatchUnit(em, part!, items, dto, createdBy),
        );
        ids.forEach((id, k) => created.push({ id, index: indexes[k] }));
      } catch (err: unknown) {
        const error = err instanceof Error ? err.message : String(err);
        for (const index of indexes)
          failed.push({ index, error, reasons: [error] });
      }
    }

    return { created, failed, total: dto.questions.length };
  }

  // ── Kiểm trùng bằng embedding (ai-svc), docs/api-contracts/ai-generation.md ──

  /** Câu đã có embedding giống `vector` nhất (độ giống = 1 − khoảng cách cosine) */
  async similar(dto: SimilarQuestionsDto) {
    const params: unknown[] = [`[${dto.vector.join(',')}]`];
    let where = 'q.embedding IS NOT NULL AND q.deleted_at IS NULL';
    if (dto.partId) {
      params.push(dto.partId);
      where += ` AND q.part_id = $${params.length}`;
    }
    if (dto.excludeIds?.length) {
      params.push(dto.excludeIds);
      where += ` AND NOT (q.id = ANY($${params.length}::uuid[]))`;
    }
    params.push(dto.limit ?? 3);
    const rows: {
      id: string;
      code: string;
      content: string;
      similarity: string;
    }[] = await this.dataSource.query(
      `SELECT q.id, COALESCE(q.code, p.code) AS code, q.content,
                1 - (q.embedding <=> $1::vector) AS similarity
           FROM content_svc.questions q
           LEFT JOIN content_svc.passages p ON p.id = q.passage_id
          WHERE ${where}
          ORDER BY q.embedding <=> $1::vector
          LIMIT $${params.length}`,
      params,
    );
    return rows.map((r) => ({
      ...r,
      similarity: Math.round(Number(r.similarity) * 1000) / 1000,
    }));
  }

  /**
   * Câu chưa có embedding (backfill). `text` ghép giống ai-svc khi sinh:
   * 600 ký tự đầu của đoạn văn / transcript, nội dung câu, các đáp án.
   */
  async withoutEmbedding(limit = 100) {
    const rows: {
      id: string;
      partId: number;
      text: string;
      remaining: string;
    }[] = await this.dataSource.query(
      `SELECT q.id, q.part_id AS "partId",
                concat_ws(E'\\n',
                  NULLIF(left(COALESCE(p.content, p.transcript, ''), 600), ''),
                  NULLIF(q.content, ''),
                  (SELECT string_agg(c.label || ') ' || c.content, ' | ' ORDER BY c.label)
                     FROM content_svc.choices c WHERE c.question_id = q.id)) AS text,
                count(*) OVER () AS remaining
           FROM content_svc.questions q
           LEFT JOIN content_svc.passages p ON p.id = q.passage_id
          WHERE q.embedding IS NULL AND q.deleted_at IS NULL
          ORDER BY q.created_at
          LIMIT $1`,
      [Math.min(Math.max(limit, 1), 200)],
    );
    return {
      remaining: Number(rows[0]?.remaining ?? 0),
      items: rows.map((r) => ({ id: r.id, partId: r.partId, text: r.text })),
    };
  }

  async setEmbeddings(dto: SetEmbeddingsDto) {
    for (const item of dto.items)
      await this.dataSource.query(
        `UPDATE content_svc.questions SET embedding = $2::vector WHERE id = $1`,
        [item.id, `[${item.embedding.join(',')}]`],
      );
    return { updated: dto.items.length };
  }

  /** Bộ kiểm tra chuẩn đề cho một câu lẻ hoặc cả nhóm câu của lô AI */
  private _batchUnitIssues(
    partCode: string,
    items: BatchCreateQuestionDto['questions'],
    formatCode: Map<number, string>,
  ): string[] {
    const content = items.flatMap((q, k) =>
      contentIssues(q.content, q.choices).map((m) =>
        items.length > 1 ? `Câu ${k + 1}: ${m}` : m,
      ),
    );
    const first = items[0];
    if (!first.passage && !first.passageId) {
      return [
        ...structureIssues(
          { ...first, part: { code: partCode }, passage: null },
          first.choices,
        ),
        ...content,
      ];
    }
    if (first.passageId) return content; // nhóm đã có sẵn: chỉ thêm câu, không kiểm lại cả nhóm
    const p = first.passage!;
    return [
      ...groupStructureIssues(
        partCode,
        {
          documents: p.documents ?? null,
          content: p.content ?? null,
          transcript: p.transcript ?? null,
          audioUrl: p.audioUrl ?? null,
          imageUrl: p.imageUrl ?? null,
          speakerCount: p.speakerCount ?? null,
        },
        items.map((q) => ({
          content: q.content,
          choices: q.choices,
          formats: (q.questionFormatIds ?? [])
            .map((id) => formatCode.get(id))
            .filter((c): c is string => !!c),
        })),
      ),
      ...content,
    ];
  }

  /** Lưu một câu lẻ hoặc cả nhóm câu (passage tạo một lần), trả id câu theo thứ tự */
  private async _saveBatchUnit(
    em: EntityManager,
    part: Part,
    items: BatchCreateQuestionDto['questions'],
    dto: BatchCreateQuestionDto,
    createdBy: string | null,
  ): Promise<string[]> {
    let passage: Passage | null = null;
    let order = 0;
    const first = items[0];
    if (first.passageId) {
      passage = await em.findOne(Passage, { where: { id: first.passageId } });
      if (!passage) throw new Error(`Không có nhóm câu ${first.passageId}`);
      order = await em.count(Question, {
        where: { passage: { id: passage.id } },
      });
    } else if (first.passage) {
      const p = first.passage;
      const passageType = p.typeCode
        ? await em.findOne(PassageType, { where: { code: p.typeCode } })
        : p.typeId
          ? await em.findOne(PassageType, { where: { id: p.typeId } })
          : null;
      const docs = (p.documents ?? []).filter((d) => d.content.trim());
      const newPassage = em.create(Passage);
      newPassage.content = (p.content ??
        (docs.length ? docs.map((d) => d.content).join('\n\n') : null)) as any;
      newPassage.documents = docs.length ? docs : null;
      newPassage.format =
        p.format ??
        (docs.length === 2 ? 'double' : docs.length === 3 ? 'triple' : null);
      newPassage.transcript = p.transcript ?? (undefined as any);
      newPassage.translation = p.translation ?? (undefined as any);
      newPassage.audioUrl = p.audioUrl ?? (undefined as any);
      newPassage.imageUrl = p.imageUrl ?? (undefined as any);
      newPassage.speakerCount = p.speakerCount ?? null;
      newPassage.part = part;
      if (passageType) newPassage.type = passageType;
      newPassage.source = 'ai';
      newPassage.sourceRef = dto.sourceRef ?? null;
      newPassage.code = await nextItemCode(em, part.code);
      passage = await em.save(newPassage);
    }

    const ids: string[] = [];
    for (const item of items) {
      const questionType = await em.findOne(QuestionType, {
        where: item.questionTypeCode
          ? { code: item.questionTypeCode }
          : { id: item.questionTypeId },
      });
      if (!questionType)
        throw new Error(
          `Không có loại câu ${item.questionTypeCode ?? item.questionTypeId}`,
        );
      const [grammarTopics, vocabTopics, questionFormats] = await Promise.all([
        item.grammarTopicIds?.length
          ? em.findBy(GrammarTopic, { id: In(item.grammarTopicIds) })
          : [],
        item.vocabTopicIds?.length
          ? em.findBy(VocabTopic, { id: In(item.vocabTopicIds) })
          : [],
        item.questionFormatIds?.length
          ? em.findBy(QuestionFormat, { id: In(item.questionFormatIds) })
          : [],
      ]);

      const question = em.create(Question);
      question.content = item.content;
      if (item.audioUrl) question.audioUrl = item.audioUrl;
      if (item.imageUrl) question.imageUrl = item.imageUrl;
      question.imageCredit = item.imageCredit ?? null;
      question.difficulty = item.difficulty as any;
      question.explanation = item.explanation as any;
      question.translation = item.translation as any;
      question.currentVersionNo = 1;
      question.isAiGenerated = true;
      question.source = 'ai';
      question.pool = dto.pool;
      question.sourceRef = dto.sourceRef ?? null;
      question.createdBy = createdBy;
      if (item.embedding) question.embedding = `[${item.embedding.join(',')}]`;
      if (!passage) question.code = await nextItemCode(em, part.code);
      question.reviewStatus = 'pending';
      question.part = part;
      question.questionType = questionType;
      if (passage) {
        question.passage = passage;
        question.groupOrder = ++order;
      }
      question.grammarTopics = grammarTopics;
      question.vocabTopics = vocabTopics;
      question.questionFormats =
        part.code === 'P2'
          ? await this._part2Formats(em, item.content, questionFormats)
          : questionFormats;
      await em.save(question);

      await em.save(
        item.choices.map((c) => em.create(Choice, { ...c, question })),
      );
      await em.save(QuestionRevision, {
        question,
        versionNo: 1,
        content: item.content,
        explanation: item.explanation ?? undefined,
        choicesSnapshot: item.choices,
        createdBy: createdBy ?? undefined,
      });
      ids.push(question.id);
    }
    return ids;
  }

  // ──────────────────────────────────────────────
  // FIND ALL — với filter + pagination + role-based visibility
  // ──────────────────────────────────────────────
  async findAll(filter: QuestionFilterDto, perms: string[] = []) {
    const { page = 1, limit = 20 } = filter;
    const isPrivileged = perms.includes('question.manage');

    const qb = this.questionRepo
      .createQueryBuilder('q')
      .leftJoinAndSelect('q.part', 'part')
      .leftJoinAndSelect('q.questionType', 'questionType')
      .leftJoinAndSelect('q.passage', 'passage')
      .leftJoinAndSelect('q.grammarTopics', 'grammarTopics')
      .leftJoinAndSelect('q.vocabTopics', 'vocabTopics')
      .leftJoinAndSelect('q.questionFormats', 'questionFormats');

    this._applyFilters(qb, filter, isPrivileged);
    if (filter.search)
      qb.andWhere('(q.content ILIKE :search OR q.code ILIKE :search)', {
        search: `%${filter.search}%`,
      });

    if (filter.sort === 'oldest') {
      // Theo mã (cấp theo thứ tự nguồn: dữ liệu mẫu theo đề gốc, câu mới theo lúc tạo),
      // không phụ thuộc vị trí của câu trong các đề
      qb.orderBy('q.code', 'ASC', 'NULLS LAST').addOrderBy(
        'q.created_at',
        'ASC',
      );
    } else {
      qb.orderBy('q.created_at', 'DESC');
    }
    qb.addOrderBy('q.id', 'ASC')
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
    const usage = isPrivileged
      ? await this._usageCounts(qIds)
      : new Map<string, number>();

    const data = questions.map((q) => {
      const choices = allChoices.filter(
        (c) =>
          (c as any).question_id === q.id || (c.question as any)?.id === q.id,
      );
      return isPrivileged
        ? { ...this._toAdminDto(q, choices), usage: usage.get(q.id) ?? 0 }
        : this._toPublicDto(q, choices);
    });

    return paginate(data, total, page, limit);
  }

  // ──────────────────────────────────────────────
  // FIND GROUPS — Ngân hàng, Part 3/4/6/7: mỗi dòng là một đoạn văn/bài nghe kèm câu con.
  // Bộ lọc áp lên câu con: nhóm hiện ra nếu có ít nhất một câu khớp.
  // ──────────────────────────────────────────────
  async findGroups(filter: QuestionFilterDto) {
    const { page = 1, limit = 20 } = filter;
    const base = this.questionRepo
      .createQueryBuilder('q')
      .innerJoin('q.passage', 'passage')
      .leftJoin('q.part', 'part')
      .leftJoin('q.questionType', 'questionType')
      .leftJoin('q.grammarTopics', 'grammarTopics')
      .leftJoin('q.vocabTopics', 'vocabTopics')
      .andWhere('passage.deleted_at IS NULL');
    this._applyFilters(base, filter, true);
    if (filter.search)
      base.andWhere(
        '(q.content ILIKE :search OR passage.content ILIKE :search OR passage.code ILIKE :search)',
        { search: `%${filter.search}%` },
      );

    const countRow = await base
      .clone()
      .select('COUNT(DISTINCT passage.id)', 'n')
      .getRawOne<{ n: string }>();
    const idRows = await base
      .clone()
      .select('passage.id', 'id')
      .addSelect('passage.code', 'code')
      .addSelect('MIN(passage.created_at)', 'created')
      .groupBy('passage.id')
      // Mặc định theo mã nhóm (thứ tự nguồn); "newest" theo lúc tạo
      .orderBy(
        filter.sort === 'newest' ? 'created' : 'code',
        filter.sort === 'newest' ? 'DESC' : 'ASC',
        'NULLS LAST',
      )
      .addOrderBy('created', 'ASC')
      .addOrderBy('passage.id', 'ASC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany<{ id: string }>();
    const total = Number(countRow?.n ?? 0);
    const passageIds = idRows.map((r) => r.id);
    if (passageIds.length === 0) return paginate([], total, page, limit);

    const data = await this._groupsByIds(passageIds);
    return paginate(data, total, page, limit);
  }

  /** Dựng dữ liệu nhóm câu (đoạn văn / bài nghe + câu con theo thứ tự) cho các passage. */
  private async _groupsByIds(passageIds: string[]) {
    // Hiện đủ mọi câu của nhóm, không chỉ câu khớp bộ lọc
    const questions = await this.questionRepo.find({
      where: { passage: { id: In(passageIds) } },
      relations: {
        part: true,
        questionType: true,
        passage: { part: true, type: true },
        grammarTopics: true,
        vocabTopics: true,
        questionFormats: true,
      },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    // Thứ tự câu trong nhóm: group_order; câu cũ chưa có thì theo số câu trong đề
    const firstNo = await this._firstOrderNo(questions.map((q) => q.id));
    const rank = (q: Question) =>
      q.groupOrder ?? 1000 + (firstNo.get(q.id) ?? 1000);
    questions.sort((a, b) => rank(a) - rank(b));
    const qIds = questions.map((q) => q.id);
    const choices = qIds.length
      ? await this.choiceRepo.find({
          where: { question: { id: In(qIds) } },
          relations: { question: true },
        })
      : [];
    const usage = await this._usageCounts(qIds);

    const data = passageIds.map((pid) => {
      const qs = questions.filter((q) => q.passage?.id === pid);
      const items = qs.map((q) => ({
        ...this._toAdminDto(
          q,
          choices.filter((c) => c.question?.id === q.id),
        ),
        usage: usage.get(q.id) ?? 0,
      }));
      const statuses = new Set(items.map((i) => i.reviewStatus));
      const passage = qs[0].passage!;
      return {
        passage: {
          id: passage.id,
          content: passage.content,
          transcript: passage.transcript,
          translation: passage.translation,
          audioUrl: passage.audioUrl,
          imageUrl: passage.imageUrl,
          format: passage.format,
          type: passage.type,
          part: passage.part,
          code: passage.code,
          source: passage.source,
          sourceRef: passage.sourceRef,
          documents: passage.documents,
          speakerCount: passage.speakerCount,
        },
        questions: items,
        // Trạng thái nhóm = trạng thái "xấu" nhất trong các câu con
        reviewStatus: statuses.has('rejected')
          ? 'rejected'
          : statuses.has('draft')
            ? 'draft'
            : statuses.has('pending')
              ? 'pending'
              : 'approved',
        issueCount: items.filter((i) => i.issues.length > 0).length,
        usage: Math.max(0, ...items.map((i) => i.usage)),
      };
    });
    return data;
  }

  /** GET /questions/groups/:passageId — một nhóm câu cho trình soạn */
  async getGroup(passageId: string) {
    const [group] = await this._groupsByIds([passageId]);
    if (!group)
      throw new NotFoundException(`Nhóm câu ${passageId} không tồn tại`);
    return group;
  }

  /**
   * Lưu một nhóm câu trong một transaction: đoạn văn / bài nghe + câu con theo thứ tự.
   * - Lưu nháp: câu mới là draft; câu đã duyệt bị sửa nội dung (chưa nằm trong đề publish) → pending.
   * - Gửi duyệt (submit): kiểm cấu trúc nhóm theo chuẩn, mọi câu → pending.
   * - Câu bị bỏ khỏi nhóm: xóa mềm, trừ khi đang nằm trong đề publish.
   */
  async saveGroup(passageId: string | null, dto: SaveGroupDto, userId: string) {
    const savedId = await this.dataSource.transaction(async (em) => {
      const part = await em.findOne(Part, { where: { id: dto.partId } });
      if (!part || !['P3', 'P4', 'P6', 'P7'].includes(part.code))
        throw new BadRequestException('Nhóm câu chỉ dùng cho Part 3, 4, 6, 7.');
      const listening = part.code === 'P3' || part.code === 'P4';

      let passage: Passage;
      if (passageId) {
        const found = await em.findOne(Passage, { where: { id: passageId } });
        if (!found)
          throw new NotFoundException(`Nhóm câu ${passageId} không tồn tại`);
        passage = found;
      } else {
        passage = em.create(Passage);
        passage.source = 'manual';
        passage.code = await nextItemCode(em, part.code);
      }
      const docs = listening
        ? []
        : (dto.documents ?? []).filter((d) => d.content.trim());
      passage.part = part;
      passage.type = dto.typeId
        ? await em.findOne(PassageType, { where: { id: dto.typeId } })
        : null;
      passage.documents = listening ? null : docs;
      // content giữ bản ghép để client hiện được trước khi hỗ trợ nhiều văn bản
      passage.content = listening
        ? (dto.transcript ?? '')
        : docs.map((d) => d.content).join('\n\n---\n\n');
      passage.transcript = dto.transcript ?? (null as any);
      // Bài nghe: một bản dịch cho transcript. Đoạn văn: bản dịch theo từng văn bản, ghép lại
      // vào translation để trang làm bài hiện tại vẫn hiển thị được
      passage.translation = listening
        ? (dto.translation ?? (null as any))
        : docs.some((d) => d.translation?.trim())
          ? docs.map((d) => d.translation ?? '').join('\n\n---\n\n')
          : (dto.translation ?? (null as any));
      passage.audioUrl = dto.audioUrl || (null as any);
      passage.imageUrl = dto.imageUrl || (null as any);
      passage.speakerCount =
        part.code === 'P3'
          ? (dto.speakerCount ?? null)
          : part.code === 'P4'
            ? 1
            : null;
      passage.format = listening
        ? null
        : docs.length >= 3
          ? 'triple'
          : docs.length === 2
            ? 'double'
            : 'single';
      passage = await em.save(passage);

      const formatCodes = await this._formatCodes(
        em,
        dto.questions.flatMap((q) => q.questionFormatIds ?? []),
      );
      if (dto.submit) {
        const issues = groupStructureIssues(
          part.code,
          passage,
          dto.questions.map((q) => ({
            content: q.content,
            choices: q.choices,
            formats: (q.questionFormatIds ?? []).map(
              (id) => formatCodes.get(id) ?? '',
            ),
          })),
          passage.source === 'mock',
        );
        if (issues.length)
          throw new BadRequestException({
            message: 'Nhóm câu chưa đủ điều kiện gửi duyệt.',
            issues,
          });
      }

      const existing = await em.find(Question, {
        where: { passage: { id: passage.id } },
      });
      const existingChoices = existing.length
        ? await em.find(Choice, {
            where: { question: { id: In(existing.map((q) => q.id)) } },
            relations: { question: true },
          })
        : [];
      const keep = new Set(dto.questions.map((q) => q.id).filter(Boolean));
      for (const old of existing.filter((q) => !keep.has(q.id))) {
        if ((await this._publishedTestCount(old.id)) > 0)
          throw new BadRequestException(
            `Câu ${old.code ?? ''} đang nằm trong đề đã publish, không bỏ khỏi nhóm được.`,
          );
        await em.softDelete(Question, old.id);
      }

      const groupType = await this._defaultQuestionType(em, true);
      for (const [i, dq] of dto.questions.entries()) {
        let q = dq.id ? existing.find((x) => x.id === dq.id) : undefined;
        if (dq.id && !q)
          throw new BadRequestException(`Câu ${dq.id} không thuộc nhóm này.`);
        const isNew = !q;
        const oldChoices = q
          ? existingChoices.filter((c) => c.question?.id === q!.id)
          : [];
        const published = q
          ? (await this._publishedTestCount(q.id)) > 0
          : false;
        const oldCorrect = oldChoices.find((c) => c.isCorrect)?.label;
        const newCorrect = dq.choices.find((c) => c.isCorrect)?.label;
        if (published && oldCorrect !== newCorrect)
          throw new BadRequestException(
            `Câu ${i + 1} đang nằm trong đề đã publish, không đổi được đáp án đúng.`,
          );
        const choicesChanged =
          JSON.stringify(
            oldChoices.map((c) => [c.label, c.content, c.isCorrect]).sort(),
          ) !==
          JSON.stringify(
            dq.choices.map((c) => [c.label, c.content, c.isCorrect]).sort(),
          );
        const changed =
          isNew ||
          choicesChanged ||
          (dq.content ?? '') !== (q!.content ?? '') ||
          (dq.explanation ?? '') !== (q!.explanation ?? '');

        if (!q) {
          q = em.create(Question);
          q.source = 'manual';
          q.isAiGenerated = false;
          q.currentVersionNo = 1;
          q.reviewStatus = 'draft';
          q.createdBy = userId ?? null;
        } else if (changed) {
          q.currentVersionNo += 1;
        }
        q.part = part;
        q.passage = passage;
        q.groupOrder = i + 1;
        q.questionType = q.questionType ?? (groupType as QuestionType);
        q.content = dq.content ?? '';
        q.translation = dq.translation ?? (null as any);
        q.audioUrl = dq.audioUrl || (null as any);
        q.explanation = dq.explanation ?? (null as any);
        q.difficulty = dq.difficulty ?? (null as any);
        Object.assign(
          q,
          await this._resolveTaxonomies(
            {
              grammarTopicIds: dq.grammarTopicIds ?? [],
              vocabTopicIds: dq.vocabTopicIds ?? [],
              questionFormatIds: dq.questionFormatIds ?? [],
            },
            em,
          ),
        );
        if (dto.submit) {
          q.reviewStatus =
            q.reviewStatus === 'approved' && !changed ? 'approved' : 'pending';
          if (q.reviewStatus === 'pending') q.reviewNote = null;
        } else if (
          !isNew &&
          changed &&
          q.reviewStatus === 'approved' &&
          !published
        ) {
          q.reviewStatus = 'pending';
        }
        q = await em.save(q);
        if (isNew || choicesChanged) await this._syncChoices(q, dq.choices, em);
        if (changed)
          await em.save(QuestionRevision, {
            question: q,
            versionNo: q.currentVersionNo,
            content: q.content,
            audioUrl: q.audioUrl,
            explanation: q.explanation,
            choicesSnapshot: dq.choices,
            createdBy: userId,
          });
      }
      return passage.id;
    });
    return this.getGroup(savedId);
  }

  /** Kiểm tra bản nháp trong trình soạn (không lưu): lỗi chặn gửi duyệt + điều kiện duyệt. */
  async check(dto: CheckDraftDto) {
    const part = await this.partRepo.findOne({ where: { id: dto.partId } });
    if (!part) throw new BadRequestException('Chưa chọn Part.');
    const formatCodes = await this._formatCodes(
      this.dataSource.manager,
      (dto.questions ?? []).flatMap((q) => q.questionFormatIds ?? []),
    );
    const labelIssues = (q: GroupQuestionDto) =>
      approvalIssues(
        {
          part,
          difficulty: q.difficulty,
          explanation: q.explanation,
          grammarTopics: q.grammarTopicIds ?? [],
          vocabTopics: q.vocabTopicIds ?? [],
          content: q.content,
          passage: {},
        },
        q.choices,
      ).filter((m) => /độ khó|chủ đề|giải thích/.test(m));

    if (!['P3', 'P4', 'P6', 'P7'].includes(part.code)) {
      const q = dto.questions?.[0];
      if (!q) return { structure: ['Chưa có câu hỏi.'], approval: [] };
      const single = {
        part,
        content: q.content,
        audioUrl: q.audioUrl,
        imageUrl: dto.imageUrl,
      };
      return {
        structure: structureIssues(single, q.choices),
        approval: labelIssues(q),
      };
    }
    const questions = dto.questions ?? [];
    return {
      structure: groupStructureIssues(
        part.code,
        dto,
        questions.map((q) => ({
          content: q.content,
          choices: q.choices,
          formats: (q.questionFormatIds ?? []).map(
            (id) => formatCodes.get(id) ?? '',
          ),
        })),
        dto.legacy === true,
      ),
      approval: questions.flatMap((q, i) =>
        labelIssues(q).map((m) => `Câu ${i + 1}: ${m}`),
      ),
    };
  }

  /** id → mã dạng câu (question_formats) */
  private async _formatCodes(em: EntityManager, ids: number[]) {
    if (!ids.length) return new Map<number, string>();
    const rows = await em.findBy(QuestionFormat, { id: In([...new Set(ids)]) });
    return new Map(rows.map((f) => [f.id, f.code]));
  }

  /** Bộ lọc dùng chung cho danh sách câu và danh sách nhóm (không gồm tìm kiếm, sắp xếp). */
  private _applyFilters(
    qb: SelectQueryBuilder<Question>,
    filter: QuestionFilterDto,
    isPrivileged: boolean,
  ) {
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
    if (filter.skill)
      qb.andWhere('part.skill = :skill', { skill: filter.skill });
    if (filter.source)
      qb.andWhere('q.source = :source', { source: filter.source });
    if (filter.pool) qb.andWhere('q.pool = :pool', { pool: filter.pool });
    // Duyệt theo lô: câu do một job AI sinh ra
    if (filter.sourceRef)
      qb.andWhere('q.source_ref = :sourceRef', { sourceRef: filter.sourceRef });
    if (filter.unused)
      qb.andWhere(
        `NOT EXISTS (SELECT 1 FROM content_svc.test_questions utq
           JOIN content_svc.tests ut ON ut.id = utq.test_id
           WHERE utq.question_id = q.id AND ut.deleted_at IS NULL AND NOT ut.is_ai_generated)`,
      );
    if (filter.excludeTestId) {
      qb.andWhere(
        'NOT EXISTS (SELECT 1 FROM content_svc.test_questions etq WHERE etq.question_id = q.id AND etq.test_id = :excludeTestId)',
        { excludeTestId: filter.excludeTestId },
      );
      // Chọn câu cho trình tạo đề: chỉ câu đúng kho mà đề yêu cầu (tests/question-pool.ts)
      qb.andWhere(
        `q.pool::text = (SELECT ${requiredPoolSql('et')} FROM content_svc.tests et WHERE et.id = :excludeTestId)`,
      );
    }
    if (filter.missing === 'labels') qb.andWhere(MISSING_LABELS_SQL);
    if (filter.missing === 'explanation') qb.andWhere(MISSING_EXPLANATION_SQL);
  }

  /** Số thứ tự nhỏ nhất của câu trong các đề (dùng để xếp đúng thứ tự như đề gốc). */
  private async _firstOrderNo(ids: string[]): Promise<Map<string, number>> {
    if (ids.length === 0) return new Map();
    const rows: { question_id: string; n: number }[] =
      await this.dataSource.query(
        `SELECT question_id, MIN(order_no)::int AS n
         FROM content_svc.test_questions
         WHERE question_id = ANY($1)
         GROUP BY question_id`,
        [ids],
      );
    return new Map(rows.map((r) => [r.question_id, r.n]));
  }

  /** Số đề (không tính đề sinh riêng cho học viên) đang dùng từng câu. */
  private async _usageCounts(ids: string[]): Promise<Map<string, number>> {
    if (ids.length === 0) return new Map();
    const rows: { question_id: string; n: number }[] =
      await this.dataSource.query(
        `SELECT tq.question_id, count(DISTINCT t.id)::int AS n
         FROM content_svc.test_questions tq
         JOIN content_svc.tests t ON t.id = tq.test_id
         WHERE tq.question_id = ANY($1) AND t.deleted_at IS NULL AND NOT t.is_ai_generated
         GROUP BY tq.question_id`,
        [ids],
      );
    return new Map(rows.map((r) => [r.question_id, r.n]));
  }

  // ──────────────────────────────────────────────
  // FIND ONE
  // ──────────────────────────────────────────────
  async findOne(id: string, perms: string[] = []) {
    const question = await this._findOneWithRelations(id);
    const isPrivileged = perms.includes('question.manage');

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
      });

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
      if (dto.imageUrl !== undefined) {
        // Đổi sang ảnh khác thì ghi công ảnh cũ không còn đúng
        if (dto.imageUrl !== question.imageUrl) question.imageCredit = null;
        question.imageUrl = dto.imageUrl;
      }
      // Ảnh chọn từ Unsplash gửi kèm ghi công (ghi đè sau khi đổi ảnh)
      if (dto.imageCredit !== undefined) question.imageCredit = dto.imageCredit;
      if (dto.difficulty !== undefined) question.difficulty = dto.difficulty;
      if (dto.translation !== undefined) question.translation = dto.translation;
      if (dto.explanation !== undefined) question.explanation = dto.explanation;

      // Update Taxonomies
      const taxonomies = await this._resolveTaxonomies(dto, em);
      if (taxonomies.questionFormats && question.part?.code === 'P2')
        taxonomies.questionFormats = await this._part2Formats(
          em,
          question.content,
          taxonomies.questionFormats,
        );
      Object.assign(question, taxonomies);

      await em.save(question);

      let finalChoices = currentChoices;
      if (dto.choices !== undefined) {
        finalChoices = await this._syncChoices(question, dto.choices, em);
      }

      // Trạng thái: "Gửi duyệt" → kiểm cấu trúc rồi pending; câu đã duyệt bị sửa nội dung mà
      // chưa nằm trong đề publish → quay về pending (docs: chốt đợt A trình soạn)
      if (dto.submit) {
        const fresh = await this._findOneWithRelations(id, em);
        const issues = structureIssues(fresh, finalChoices);
        if (issues.length)
          throw new BadRequestException({
            message: 'Câu hỏi chưa đủ điều kiện gửi duyệt.',
            issues,
          });
        if (question.reviewStatus !== 'approved' || contentChanged) {
          question.reviewStatus = 'pending';
          question.reviewNote = null;
          await em.save(question);
        }
      } else if (
        contentChanged &&
        question.reviewStatus === 'approved' &&
        (await this._publishedTestCount(id)) === 0
      ) {
        question.reviewStatus = 'pending';
        await em.save(question);
      }

      // Save revision for the new version
      if (contentChanged) {
        // Giải thích AI đã cache là của nội dung cũ (cả bản trong bộ nhớ, kẻo save sau ghi lại)
        question.aiExplanation = null as unknown as string;
        await em.query(
          `UPDATE content_svc.questions SET ai_explanation = NULL, ai_choice_explanations = '{}' WHERE id = $1`,
          [question.id],
        );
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
      });
      return this._toAdminDto(updatedQuestion, updatedChoices);
    });
  }

  // ──────────────────────────────────────────────
  // REVIEW — chỉ admin
  // ──────────────────────────────────────────────
  /**
   * Chuyển câu sang kho khác (tests/question-pool.ts). Câu thuộc nhóm thì cả nhóm chuyển cùng.
   * - sang practice: câu không được nằm trong đề đo chưa lưu trữ (lưu trữ đề trước để "thả" câu).
   * - sang exam: câu chưa từng nằm trong đề luyện (học viên có thể đã thấy khi luyện).
   */
  async changePool(questionIds: string[], pool: QuestionPool) {
    const ids: { id: string; code: string | null }[] =
      await this.dataSource.query(
        `SELECT q.id, COALESCE(p.code, q.code) AS code
         FROM content_svc.questions q
         LEFT JOIN content_svc.passages p ON p.id = q.passage_id
         WHERE q.deleted_at IS NULL AND (q.id = ANY($1) OR q.passage_id IN (
           SELECT passage_id FROM content_svc.questions WHERE id = ANY($1) AND passage_id IS NOT NULL))`,
        [questionIds],
      );
    if (ids.length === 0)
      throw new NotFoundException('Không tìm thấy câu hỏi nào');
    const all = ids.map((r) => r.id);

    const blockedSql =
      pool === 'practice'
        ? inMeasurementSql('q.id')
        : inPracticeTestSql('q.id');
    const blocked: { code: string | null }[] = await this.dataSource.query(
      `SELECT DISTINCT COALESCE(p.code, q.code) AS code
       FROM content_svc.questions q
       LEFT JOIN content_svc.passages p ON p.id = q.passage_id
       WHERE q.id = ANY($1) AND q.pool <> $2 AND ${blockedSql}`,
      [all, pool],
    );
    if (blocked.length > 0) {
      const codes = blocked
        .map((b) => b.code ?? '?')
        .slice(0, 10)
        .join(', ');
      throw new BadRequestException(
        pool === 'practice'
          ? `${blocked.length} câu/nhóm đang nằm trong Full test / Mini test tổng hợp (${codes}). Lưu trữ đề đó trước khi chuyển sang ${POOL_LABELS.practice}.`
          : `${blocked.length} câu/nhóm đã nằm trong đề luyện, học viên có thể đã gặp (${codes}). Không chuyển sang ${POOL_LABELS.exam} được.`,
      );
    }

    // pg trả [rows, rowCount] cho UPDATE
    const [, updated]: [unknown[], number] = await this.dataSource.query(
      `UPDATE content_svc.questions SET pool = $2 WHERE id = ANY($1) AND pool <> $2`,
      [all, pool],
    );
    return { pool, updated };
  }

  async review(id: string, dto: ReviewQuestionDto, reviewerId: string) {
    const question = await this._findOneWithRelations(id);
    if (dto.difficulty) question.difficulty = dto.difficulty;
    if (dto.difficultyConfirmed) {
      question.difficultyConfirmedBy = reviewerId;
      question.difficultyConfirmedAt = new Date();
    }
    if (dto.status === 'approved') {
      // Độ khó câu kho đề là giá trị khởi đầu khi tính điểm dự đoán: câu AI phải được người duyệt xác nhận
      if (
        question.source === 'ai' &&
        question.pool === 'exam' &&
        !question.difficultyConfirmedAt
      )
        throw new BadRequestException({
          message: 'Câu AI thuộc kho đề cần xác nhận độ khó trước khi duyệt.',
          issues: ['Chưa xác nhận độ khó.'],
        });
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
    if (dto.status === 'rejected' && !dto.reason?.trim()) {
      throw new BadRequestException(
        'Trả lại câu hỏi cần ghi lý do cho người soạn.',
      );
    }
    question.reviewStatus = dto.status;
    question.reviewedBy = reviewerId;
    question.reviewNote = dto.status === 'rejected' ? dto.reason!.trim() : null;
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
  /** Nhãn đáp án đúng của các câu (tối đa 200 id hợp lệ) */
  /** Snapshot các revision đã cũ (version_no khác bản hiện tại của câu), dùng cho xem lại bài (FR-15). */
  async revisionSnapshots(ids: string[]) {
    const valid = [...new Set(ids.filter((id) => UUID_RE.test(id)))].slice(
      0,
      300,
    );
    if (!valid.length) return {};
    const rows: {
      id: string;
      question_id: string;
      version_no: number;
      content: string;
      choices_snapshot:
        { label?: string; content?: string; isCorrect?: boolean }[] | null;
    }[] = await this.revisionRepo.manager.query(
      `SELECT r.id, r.question_id, r.version_no, r.content, r.choices_snapshot
       FROM content_svc.question_revisions r
       JOIN content_svc.questions q ON q.id = r.question_id
       WHERE r.id = ANY($1::uuid[]) AND r.version_no <> q.current_version_no`,
      [valid],
    );
    return Object.fromEntries(
      rows.map((r) => {
        const choices = (r.choices_snapshot ?? []).filter((c) => c?.label);
        return [
          r.id,
          {
            questionId: r.question_id,
            versionNo: r.version_no,
            content: r.content,
            choices: choices.map((c) => ({
              label: c.label,
              content: c.content ?? '',
            })),
            correctLabel: choices.find((c) => c.isCorrect)?.label ?? null,
          },
        ];
      }),
    );
  }

  async answerKey(ids: string[]) {
    const valid = [...new Set(ids.filter((id) => UUID_RE.test(id)))].slice(
      0,
      200,
    );
    if (!valid.length) return {};
    const rows = await this.choiceRepo
      .createQueryBuilder('c')
      .select(['c.label AS label', 'c.question_id AS "questionId"'])
      .where('c.question_id IN (:...ids)', { ids: valid })
      .andWhere('c.is_correct = true')
      .getRawMany<{ label: string; questionId: string }>();
    return Object.fromEntries(rows.map((r) => [r.questionId, r.label]));
  }

  /**
   * Giải thích cho học viên.
   * - Mặc định: giải thích do người soạn viết (`explanation`); chưa có thì dùng giải thích AI.
   * - `ai = true` (nút "Hỏi AI giải thích thêm"): luôn trả giải thích AI có RAG, sinh lần đầu rồi cache
   *   vào `ai_explanation`, kèm dòng "Nguồn tham chiếu" (tên mục kho tri thức đã dùng).
   */
  async explainQuestion(id: string, ai = false, chosen?: string) {
    const question = await this._findOneWithRelations(id);
    const choices = await this.choiceRepo.find({ where: { question: { id } } });
    // FR-18: học viên chọn sai → giải thích riêng vì sao lựa chọn đó sai (cache theo nhãn)
    const wrongChoice =
      ai && chosen
        ? choices.find((c) => c.label === chosen && !c.isCorrect)
        : undefined;
    if (wrongChoice)
      return this._explainChoice(question, choices, wrongChoice.label);

    if (!ai && question.explanation?.trim()) {
      return { explanation: question.explanation, kind: 'author' as const };
    }
    if (question.aiExplanation) {
      return { explanation: question.aiExplanation, kind: 'ai' as const };
    }

    const aiSvcUrl = process.env.AI_SVC_URL || 'http://ai-svc:8000';
    try {
      const response = await fetch(`${aiSvcUrl}/explain-question`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-secret': internalSecret(),
        },
        body: JSON.stringify(this._explainPayload(question, choices)),
      });
      if (!response.ok) {
        throw new Error(`AI Service returned ${response.status}`);
      }
      const data = (await response.json()) as {
        ai_explanation: string;
        sources?: { id: string; title: string }[];
      };
      const sources = (data.sources ?? []).map((s) => s.title);
      const text = sources.length
        ? `${data.ai_explanation}\n\n**Nguồn tham chiếu:** ${sources.join('; ')}`
        : data.ai_explanation;
      await this.questionRepo.update(id, { aiExplanation: text });
      return { explanation: text, kind: 'ai' as const, sources };
    } catch (error: any) {
      throw new BadRequestException(
        'AI chưa giải thích được câu này, thử lại sau. (' + error.message + ')',
      );
    }
  }

  /** Body gửi ai-svc /explain-question (dùng chung cho giải thích chung và theo lựa chọn). */
  private _explainPayload(question: Question, choices: Choice[]) {
    return {
      question_content: question.content,
      choices: [...choices]
        .sort((x, y) => x.label.localeCompare(y.label))
        .map((c) => ({
          label: c.label,
          content: c.content,
          isCorrect: c.isCorrect,
        })),
      part_code: question.part?.code,
      grammar_topic_codes: (question.grammarTopics ?? [])
        .map((t) => t.code)
        .filter(Boolean),
      passage_content:
        question.passage?.transcript || question.passage?.content || null,
      group_order: question.groupOrder ?? null,
    };
  }

  private async _explainChoice(
    question: Question,
    choices: Choice[],
    label: string,
  ) {
    const cached: { cache: Record<string, string> | null }[] =
      await this.questionRepo.manager.query(
        `SELECT ai_choice_explanations AS cache FROM content_svc.questions WHERE id = $1`,
        [question.id],
      );
    const hit = cached[0]?.cache?.[label];
    if (hit) return { explanation: hit, kind: 'ai' as const, chosen: label };

    const aiSvcUrl = process.env.AI_SVC_URL || 'http://ai-svc:8000';
    try {
      const response = await fetch(`${aiSvcUrl}/explain-question`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-secret': internalSecret(),
        },
        body: JSON.stringify({
          ...this._explainPayload(question, choices),
          chosen_label: label,
        }),
      });
      if (!response.ok) {
        throw new Error(`AI Service returned ${response.status}`);
      }
      const data = (await response.json()) as {
        ai_explanation: string;
        sources?: { id: string; title: string }[];
      };
      const sources = (data.sources ?? []).map((s) => s.title);
      const text = sources.length
        ? `${data.ai_explanation}\n\n**Nguồn tham chiếu:** ${sources.join('; ')}`
        : data.ai_explanation;
      // Ghi một khóa, không ghi đè cache của lựa chọn khác
      await this.questionRepo.manager.query(
        `UPDATE content_svc.questions
         SET ai_choice_explanations = ai_choice_explanations || jsonb_build_object($2::text, $3::text)
         WHERE id = $1`,
        [question.id, label, text],
      );
      return { explanation: text, kind: 'ai' as const, chosen: label, sources };
    } catch (error: any) {
      throw new BadRequestException(
        'AI chưa giải thích được câu này, thử lại sau. (' + error.message + ')',
      );
    }
  }

  /**
   * Bản dịch các phương án của câu (nút "Dịch đáp án"). Phương án nào chưa có bản dịch thì nhờ AI dịch, lưu vào
   * `choices.translation` — lần sau đọc thẳng từ DB, không dịch lại (giống giải thích AI của câu).
   */
  async translateChoices(id: string) {
    const question = await this._findOneWithRelations(id);
    const choices = (
      await this.choiceRepo.find({ where: { question: { id } } })
    ).sort((x, y) => x.label.localeCompare(y.label));

    const missing = choices.filter(
      (c) => !c.translation?.trim() && c.content?.trim(),
    );
    if (missing.length > 0) {
      const aiSvcUrl = process.env.AI_SVC_URL || 'http://ai-svc:8000';
      try {
        const response = await fetch(`${aiSvcUrl}/translate-choices`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-internal-secret': internalSecret(),
          },
          body: JSON.stringify({
            question_content: question.content || null,
            passage_content:
              question.passage?.transcript || question.passage?.content || null,
            choices: missing.map((c) => ({
              label: c.label,
              content: c.content,
            })),
          }),
        });
        if (!response.ok)
          throw new Error(`AI Service returned ${response.status}`);
        const data = (await response.json()) as {
          translations: Record<string, string>;
        };
        for (const c of missing) {
          const vi = data.translations?.[c.label]?.trim();
          if (!vi) continue;
          c.translation = vi;
          await this.choiceRepo.update(c.id, { translation: vi });
        }
      } catch (error: any) {
        throw new BadRequestException(
          'AI chưa dịch được đáp án của câu này, thử lại sau. (' +
            error.message +
            ')',
        );
      }
    }
    return {
      choices: choices.map((c) => ({
        id: c.id,
        label: c.label,
        translation: c.translation ?? null,
      })),
    };
  }

  // ──────────────────────────────────────────────
  // STATS — số liệu cho ngân hàng câu hỏi (admin)
  // ──────────────────────────────────────────────
  /**
   * Số liệu ngân hàng. Dải số liệu (tổng, chờ duyệt…) luôn đếm toàn ngân hàng; số câu / nhóm từng Part đếm theo
   * cùng bộ lọc với danh sách (trạng thái, còn thiếu, độ khó, nguồn, kho, lô, tìm kiếm), để số trên tab Part khớp bảng.
   */
  async stats(filter: QuestionFilterDto = {}) {
    const [row] = await this.dataSource.query(`
      SELECT count(*)::int                                            AS total,
             count(*) FILTER (WHERE ${MISSING_LABELS_SQL})::int       AS missing_labels,
             count(*) FILTER (WHERE q.difficulty IS NULL)::int        AS missing_difficulty,
             count(*) FILTER (WHERE ${MISSING_TOPIC_SQL})::int        AS missing_topic,
             count(*) FILTER (WHERE ${MISSING_EXPLANATION_SQL})::int  AS missing_explanation,
             count(*) FILTER (WHERE q.review_status = 'pending')::int AS pending,
             count(*) FILTER (WHERE q.review_status = 'draft')::int   AS drafts,
             count(*) FILTER (WHERE q.is_ai_generated)::int           AS ai_generated
      FROM content_svc.questions q
      LEFT JOIN content_svc.parts part ON part.id = q.part_id
      WHERE q.deleted_at IS NULL`);
    const partQb = this.questionRepo
      .createQueryBuilder('q')
      .innerJoin('q.part', 'part')
      .leftJoin('q.questionType', 'questionType')
      .leftJoin('q.grammarTopics', 'grammarTopics')
      .leftJoin('q.vocabTopics', 'vocabTopics')
      .select('part.code', 'code')
      .addSelect('count(DISTINCT q.id)::int', 'questions')
      .addSelect('count(DISTINCT q.passage_id)::int', 'groups')
      .groupBy('part.code')
      .orderBy('part.code');
    this._applyFilters(partQb, { ...filter, partId: undefined }, true);
    if (filter.search)
      partQb.andWhere('(q.content ILIKE :search OR q.code ILIKE :search)', {
        search: `%${filter.search}%`,
      });
    const byPart: { code: string; questions: number; groups: number }[] =
      await partQb.getRawMany();
    return {
      byPart,
      total: row.total,
      labeled: row.total - row.missing_labels,
      missingLabels: row.missing_labels,
      missingDifficulty: row.missing_difficulty,
      missingTopic: row.missing_topic,
      missingExplanation: row.missing_explanation,
      pending: row.pending,
      drafts: row.drafts,
      aiGenerated: row.ai_generated,
    };
  }

  // ──────────────────────────────────────────────
  // INTERNAL — ai-svc gắn nhãn (x-internal-secret)
  // ──────────────────────────────────────────────

  /** Câu cần gắn nhãn, kèm đủ ngữ cảnh cho AI (đáp án, đoạn văn, nhãn hiện có). */
  async findForTagging(opts: {
    ids?: string[];
    limit?: number;
    /** Lấy cả câu đã đủ nhãn nhưng còn thiếu giải thích */
    withExplanation?: boolean;
    /** Mã Part (vd. P1): chỉ lấy câu của Part đó chưa có dạng câu riêng của Part (question_formats.part_id) */
    missingFormat?: string;
  }) {
    const qb = this.questionRepo
      .createQueryBuilder('q')
      .leftJoinAndSelect('q.part', 'part')
      .leftJoinAndSelect('q.passage', 'passage')
      .leftJoinAndSelect('q.choices', 'choices')
      .leftJoinAndSelect('q.grammarTopics', 'grammarTopics')
      .leftJoinAndSelect('q.vocabTopics', 'vocabTopics')
      .leftJoinAndSelect('q.questionFormats', 'questionFormats');
    if (opts.ids?.length) qb.where('q.id IN (:...ids)', { ids: opts.ids });
    else if (opts.missingFormat)
      qb.where('part.code = :partCode', { partCode: opts.missingFormat })
        .andWhere('q.deleted_at IS NULL')
        .andWhere(
          `NOT EXISTS (SELECT 1 FROM content_svc.question_question_formats x
             JOIN content_svc.question_formats f ON f.id = x.format_id
            WHERE x.question_id = q.id AND f.part_id = q.part_id)`,
        );
    else
      qb.where(
        opts.withExplanation
          ? `(${MISSING_LABELS_SQL} OR ${MISSING_EXPLANATION_SQL})`
          : MISSING_LABELS_SQL,
      );
    qb.orderBy('part.code', 'ASC')
      .addOrderBy('passage.code', 'ASC')
      .addOrderBy('q.group_order', 'ASC')
      .addOrderBy('q.code', 'ASC');
    if (!opts.ids?.length) qb.take(Math.min(opts.limit ?? 500, 500));
    const rows = await qb.getMany();
    return rows.map((q) => ({
      id: q.id,
      partCode: q.part?.code ?? null,
      code: q.code ?? q.passage?.code ?? null,
      passageId: q.passage?.id ?? null,
      groupOrder: q.groupOrder ?? null,
      sourceRef: q.sourceRef ?? null,
      content: q.content,
      passage: q.passage?.content ? q.passage.content.slice(0, 6000) : null,
      imageUrl: q.imageUrl ?? null,
      explanation: q.explanation ?? null,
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
      // Giải thích chỉ điền khi đang trống, không ghi đè nội dung người soạn
      if (dto.explanation?.trim() && !question.explanation?.trim())
        question.explanation = dto.explanation.trim();
      // Bỏ explanation khỏi phần nhãn (đã xử lý riêng ở trên)
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { explanation: _skip, ...labels } = dto;
      Object.assign(question, await this._resolveTaxonomies(labels as any, em));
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

  /** QuestionType mặc định: 'group' nếu thuộc nhóm câu, 'single' nếu là câu lẻ. */
  async _defaultQuestionType(em: EntityManager, inGroup: boolean) {
    return em.findOne(QuestionType, {
      where: { code: inGroup ? 'group' : 'single' },
    });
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

  /** Câu Part 2: dạng câu theo câu chữ khi người soạn / AI chưa chọn dạng Part 2 (listening-formats.ts) */
  private async _part2Formats(
    em: EntityManager,
    content: string,
    formats: QuestionFormat[],
  ): Promise<QuestionFormat[]> {
    const codes = part2FormatCodes(
      content ?? '',
      formats.map((f) => f.code),
    );
    const kept = formats.filter((f) => codes.includes(f.code));
    return kept.length === codes.length
      ? kept
      : em.findBy(QuestionFormat, { code: In(codes) });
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
      imageCredit: question.imageCredit,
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
      reviewNote: question.reviewNote,
      reviewedBy: question.reviewedBy,
      isAiGenerated: question.isAiGenerated,
      code: question.code,
      source: question.source,
      sourceRef: question.sourceRef,
      pool: question.pool,
      currentVersionNo: question.currentVersionNo,
      createdBy: question.createdBy,
      difficultyConfirmedBy: question.difficultyConfirmedBy,
      difficultyConfirmedAt: question.difficultyConfirmedAt,
      // Lý do chưa duyệt được (rỗng = đủ điều kiện). Admin hiện thành cờ "thiếu".
      issues: [
        ...approvalIssues(question, choices),
        ...(question.source === 'ai' &&
        question.pool === 'exam' &&
        !question.difficultyConfirmedAt
          ? ['Chưa xác nhận độ khó (câu AI thuộc kho đề).']
          : []),
      ],
      choices: choices.map((c) => ({
        id: c.id,
        label: c.label,
        content: c.content,
        isCorrect: c.isCorrect, // có ở đây
      })),
    };
  }
}
