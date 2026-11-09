import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import {
  Collocation,
  RelatedWord,
  Vocabulary,
} from './entities/vocabulary.entity';
import { VocabularySet } from './entities/vocabulary-set.entity';
import { VocabTopic } from '../taxonomy/entities/vocab-topic.entity';
import {
  CreateVocabularyDto,
  defaultLevel,
  levelFits,
} from './dto/create-vocabulary.dto';
import { completedTests } from './practice-attempts.client';
import { measurementTestSql } from '../tests/question-pool';
import { UpdateVocabularyDto } from './dto/update-vocabulary.dto';
import { VocabularyFilterDto } from './dto/vocabulary-filter.dto';
import { CreateVocabSetDto } from './dto/create-vocab-set.dto';
import { UpdateVocabSetDto } from './dto/update-vocab-set.dto';
import { QuickSaveVocabDto } from './dto/quick-save-vocab.dto';
import { UpdatePersonalVocabDto } from './dto/update-personal-vocab.dto';
import { SrsQuality, StudyMode } from './dto/evaluate-vocabulary.dto';
import { paginate } from '../../common/dto/pagination.dto';
import { UserVocabularyProgress } from './entities/user-vocabulary-progress.entity';
import { previewLabels, scheduleNext } from './srs';

/** Bản dịch ví dụ + từ liên quan có trong dto (bỏ dòng trống, bỏ trùng); trường không gửi thì không đụng */
function richDetails(dto: Partial<CreateVocabularyDto>) {
  const words = (
    list?: { word: string; partOfSpeech?: string | null; meaningVi?: string }[],
  ) => {
    if (!list) return undefined;
    const seen = new Set<string>();
    return list
      .map((w) => ({
        word: w.word.trim(),
        partOfSpeech: w.partOfSpeech || null,
        meaningVi: w.meaningVi?.trim() ?? '',
      }))
      .filter(
        (w) =>
          w.word &&
          !seen.has(w.word.toLowerCase()) &&
          seen.add(w.word.toLowerCase()),
      );
  };
  const out: Record<string, unknown> = {};
  if (dto.exampleTranslation !== undefined)
    out.exampleTranslation = dto.exampleTranslation?.trim() || null;
  if (dto.wordFamily) out.wordFamily = words(dto.wordFamily);
  if (dto.synonyms) out.synonyms = words(dto.synonyms);
  if (dto.antonyms) out.antonyms = words(dto.antonyms);
  if (dto.collocations)
    out.collocations = dto.collocations
      .map((c) => ({
        phrase: c.phrase.trim(),
        meaningVi: c.meaningVi?.trim() ?? '',
      }))
      .filter((c) => c.phrase);
  return out;
}

/** Giọng chính của từng ngôn ngữ (khớp ai-svc VOICES_BY_LANGUAGE): audio_url luôn là giọng này */
export const PRIMARY_ACCENT: Record<string, string> = {
  en: 'us',
  zh: 'cn',
  ja: 'jp',
};

/** Bỏ khoá rỗng / null (gỡ một giọng) */
function audioVariants(v?: Record<string, string | null>) {
  return Object.fromEntries(
    Object.entries(v ?? {}).filter(
      ([k, url]) => k && typeof url === 'string' && url.trim(),
    ),
  ) as Record<string, string>;
}

/** Giọng có phiên âm riêng (tiếng Anh: Mỹ, Anh) */
const IPA_ACCENTS = ['us', 'uk'];

/** Chỉ giữ giọng hợp lệ có phiên âm không rỗng, cắt gọn ≤ 100 ký tự (cột pronunciation cũng dài 100) */
function ipaVariants(v?: Record<string, string | null> | null) {
  return Object.fromEntries(
    IPA_ACCENTS.flatMap((k) => {
      const ipa = v?.[k];
      return typeof ipa === 'string' && ipa.trim()
        ? [[k, ipa.trim().slice(0, 100)]]
        : [];
    }),
  ) as Record<string, string>;
}

/** Phiên âm chính (giọng Mỹ, không có thì giọng Anh) từ các biến thể; rỗng thì undefined */
const primaryIpa = (v: Record<string, string>) => v.us ?? v.uk;

/** Người soạn từ vựng (quyền vocabulary.manage): thấy từ chờ duyệt, quản lý bộ từ hệ thống */
const isStaff = (perms: string[] = []) => perms.includes('vocabulary.manage');

/** Bộ lưu nhanh của mỗi học viên (tự tạo khi lưu từ đầu tiên) */
export const NOTEBOOK_SET_NAME = 'Sổ tay lưu trữ';

type ReviewStatus = 'pending' | 'approved' | 'rejected';

export interface CardProgress {
  masteryLevel: string;
  intervalDays: number;
  nextReviewAt: Date | null;
  lastReviewedAt: Date | null;
  correctCount: number;
  wrongCount: number;
}

/** Từ kèm tiến độ của người đang học (dùng cho màn học / danh sách từ trong bộ) */
export type VocabCard = Vocabulary & {
  isPersonal: boolean;
  progress: CardProgress | null;
  previews?: Record<SrsQuality, string>;
};

/** Khóa so trùng trong kho chung: cùng từ (không phân biệt hoa thường) và cùng từ loại */
const dedupeKey = (word: string, pos?: string | null) =>
  `${word.trim().toLowerCase()}|${(pos ?? '').trim().toLowerCase()}`;

const MAX_RELATED = 5;

const str = (v: unknown, max: number) =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

/** Lọc từ liên quan do client gửi lên: bỏ phần tử sai dạng, cắt độ dài, tối đa MAX_RELATED */
function cleanRelatedWords(list?: unknown[]): RelatedWord[] {
  return (list ?? [])
    .map((i) => i as Record<string, unknown>)
    .map((i) => ({
      word: str(i?.word, 100),
      partOfSpeech: str(i?.partOfSpeech, 20) || null,
      meaningVi: str(i?.meaningVi, 200),
    }))
    .filter((i) => i.word)
    .slice(0, MAX_RELATED);
}

function cleanCollocations(list?: unknown[]): Collocation[] {
  return (list ?? [])
    .map((i) => i as Record<string, unknown>)
    .map((i) => ({
      phrase: str(i?.phrase, 100),
      meaningVi: str(i?.meaningVi, 200),
    }))
    .filter((i) => i.phrase)
    .slice(0, MAX_RELATED);
}

@Injectable()
export class VocabularyService {
  constructor(
    @InjectRepository(Vocabulary)
    private readonly vocabRepo: Repository<Vocabulary>,
    @InjectRepository(VocabularySet)
    private readonly setRepo: Repository<VocabularySet>,
    @InjectRepository(VocabTopic)
    private readonly topicRepo: Repository<VocabTopic>,
    @InjectRepository(UserVocabularyProgress)
    private readonly userVocabProgressRepo: Repository<UserVocabularyProgress>,
  ) {}

  // ──────────────────────────────────────────────
  // KHO TỪ CHUNG (admin / content manager)
  // ──────────────────────────────────────────────

  /** Admin tạo thì duyệt luôn; content manager tạo thì vào hàng đợi duyệt. */
  async createVocab(dto: CreateVocabularyDto, perms: string[] = []) {
    const topic = await this.topicRepo.findOne({ where: { id: dto.topicId } });
    if (!topic)
      throw new NotFoundException(`Không tìm thấy chủ đề ${dto.topicId}`);

    const word = dto.word.trim();
    const language = dto.language ?? 'en';
    if (dto.difficulty && !levelFits(language, dto.difficulty))
      throw new BadRequestException(
        `Cấp độ ${dto.difficulty} không thuộc thang của ngôn ngữ ${language}`,
      );
    const dup = await this.findBankDuplicates([
      { word, partOfSpeech: dto.partOfSpeech },
    ]);
    if (dup.size > 0) {
      throw new ConflictException(
        `Từ "${word}"${dto.partOfSpeech ? ` (${dto.partOfSpeech})` : ''} đã có trong kho`,
      );
    }

    const vocab = this.vocabRepo.create({
      word,
      language,
      partOfSpeech: dto.partOfSpeech,
      pronunciation:
        dto.pronunciation ?? primaryIpa(ipaVariants(dto.pronunciationVariants)),
      pronunciationVariants: ipaVariants(dto.pronunciationVariants),
      audioUrl: dto.audioUrl,
      meaningVi: dto.meaningVi,
      meaningEn: dto.meaningEn,
      exampleSentence: dto.exampleSentence,
      ...richDetails(dto),
      audioVariants: audioVariants(dto.audioVariants),
      topic,
      difficulty: dto.difficulty ?? defaultLevel(language),
      isAiGenerated: false,
      // Người có quyền duyệt tạo từ thì duyệt luôn
      reviewStatus: perms.includes('vocabulary.review')
        ? 'approved'
        : 'pending',
      ownerId: null,
    });

    return this.vocabRepo.save(vocab);
  }

  /** Lưu lô từ do AI sinh (đã qua bước chọn ở admin) → chờ duyệt. Bỏ qua từ trùng kho / trùng trong lô. */
  async batchCreate(dtos: CreateVocabularyDto[]) {
    if (!Array.isArray(dtos) || dtos.length === 0) {
      return {
        total: 0,
        inserted: 0,
        skipped: 0,
        skippedWords: [],
        createdIds: [],
        createdItems: [],
      };
    }

    const valid = dtos.filter(
      (d) => typeof d?.word === 'string' && d.word.trim(),
    );
    const existing = await this.findBankDuplicates(valid);
    const existingItems = await this.findBankMatches(
      valid.filter((d) => existing.has(dedupeKey(d.word, d.partOfSpeech))),
    );

    const seen = new Set<string>();
    const toInsert: CreateVocabularyDto[] = [];
    const skippedWords: string[] = [];
    for (const dto of valid) {
      const key = dedupeKey(dto.word, dto.partOfSpeech);
      if (existing.has(key) || seen.has(key)) {
        skippedWords.push(dto.word);
      } else {
        seen.add(key);
        toInsert.push(dto);
      }
    }

    if (toInsert.length === 0) {
      return {
        total: dtos.length,
        inserted: 0,
        skipped: skippedWords.length,
        skippedWords,
        existingItems,
        createdIds: [],
        createdItems: [],
      };
    }

    const topicIds = [
      ...new Set(toInsert.map((d) => d.topicId).filter((id) => id != null)),
    ];
    const topics = topicIds.length
      ? await this.topicRepo.findBy({ id: In(topicIds) })
      : [];
    const topicMap = new Map(topics.map((t) => [t.id, t]));

    const newEntities = toInsert.map((dto) => {
      // AI có khi trả topic_id null / không có: vẫn lưu (chưa có chủ đề), không làm hỏng cả lô
      const topic = topicMap.get(dto.topicId) ?? null;
      return this.vocabRepo.create({
        word: dto.word.trim(),
        language: dto.language ?? 'en',
        partOfSpeech: dto.partOfSpeech,
        pronunciation:
          dto.pronunciation ??
          primaryIpa(ipaVariants(dto.pronunciationVariants)),
        pronunciationVariants: ipaVariants(dto.pronunciationVariants),
        audioUrl: dto.audioUrl,
        meaningVi: dto.meaningVi,
        meaningEn: dto.meaningEn,
        exampleSentence: dto.exampleSentence,
        ...richDetails(dto),
        topic,
        difficulty: levelFits(dto.language, dto.difficulty)
          ? dto.difficulty
          : defaultLevel(dto.language),
        isAiGenerated: true,
        reviewStatus: 'pending',
        ownerId: null,
      });
    });

    await this.vocabRepo.save(newEntities, { chunk: 50 });

    return {
      total: dtos.length,
      inserted: newEntities.length,
      skipped: skippedWords.length,
      skippedWords,
      existingItems,
      createdIds: newEntities.map((e) => e.id),
      createdItems: newEntities.map((e) => ({ id: e.id, word: e.word })),
    };
  }

  /** Từ kho chung (chưa xoá) khớp word|pos của `items` → { id, word } */
  private async findBankMatches(
    items: { word: string; partOfSpeech?: string | null }[],
  ) {
    if (items.length === 0) return [];
    const keys = new Set(items.map((i) => dedupeKey(i.word, i.partOfSpeech)));
    const words = [...new Set(items.map((i) => i.word.trim().toLowerCase()))];
    const rows = await this.vocabRepo
      .createQueryBuilder('v')
      .select(['v.id', 'v.word', 'v.partOfSpeech'])
      .where('LOWER(v.word) IN (:...words)', { words })
      .andWhere('v.owner_id IS NULL')
      .getMany();
    return rows
      .filter((r) => keys.has(dedupeKey(r.word, r.partOfSpeech)))
      .map((r) => ({ id: r.id, word: r.word }));
  }

  /** Khóa trùng (word|pos) của các từ đã có trong kho chung, trong số `items` */
  private async findBankDuplicates(
    items: { word: string; partOfSpeech?: string | null }[],
  ) {
    if (items.length === 0) return new Set<string>();
    const words = [...new Set(items.map((i) => i.word.trim().toLowerCase()))];
    const rows = await this.vocabRepo
      .createQueryBuilder('v')
      .select(['v.word', 'v.partOfSpeech'])
      .where('LOWER(v.word) IN (:...words)', { words })
      .andWhere('v.owner_id IS NULL')
      .getMany();
    const bank = new Set(rows.map((r) => dedupeKey(r.word, r.partOfSpeech)));
    return new Set(
      items
        .map((i) => dedupeKey(i.word, i.partOfSpeech))
        .filter((k) => bank.has(k)),
    );
  }

  async getExistingWords(topicId?: number) {
    const qb = this.vocabRepo
      .createQueryBuilder('v')
      .select('v.word')
      .where('v.owner_id IS NULL');
    if (topicId) qb.andWhere('v.topic_id = :topicId', { topicId });
    const results = await qb.getMany();
    return results.map((r) => r.word);
  }

  /** Danh sách kho chung. Học viên / khách chỉ thấy từ đã duyệt; từ cá nhân không bao giờ nằm ở đây. */
  async findAllVocab(filter: VocabularyFilterDto, perms: string[] = []) {
    const { page = 1, limit = 20 } = filter;

    const qb = this.vocabRepo
      .createQueryBuilder('v')
      .leftJoinAndSelect('v.topic', 'topic')
      .where('v.owner_id IS NULL');

    if (!isStaff(perms)) {
      qb.andWhere('v.reviewStatus = :status', { status: 'approved' });
    } else if (filter.reviewStatus) {
      qb.andWhere('v.reviewStatus = :status', { status: filter.reviewStatus });
    }

    if (filter.topicId)
      qb.andWhere('topic.id = :topicId', { topicId: filter.topicId });
    if (filter.difficulty)
      qb.andWhere('v.difficulty = :diff', { diff: filter.difficulty });
    if (filter.partOfSpeech)
      qb.andWhere('v.partOfSpeech = :pos', { pos: filter.partOfSpeech });
    if (filter.search) {
      qb.andWhere(
        '(v.word ILIKE :search OR v.meaningVi ILIKE :search OR v.meaningEn ILIKE :search)',
        { search: `%${filter.search}%` },
      );
    }
    if (filter.language)
      qb.andWhere('v.language = :lang', { lang: filter.language });
    if (filter.missingAudio === 'true') {
      qb.andWhere("(v.audioUrl IS NULL OR v.audioUrl = '')");
    }
    const staff = isStaff(perms);
    if (staff && filter.missing === 'example')
      qb.andWhere("(v.exampleSentence IS NULL OR v.exampleSentence = '')");
    if (staff && filter.missing === 'sets')
      qb.andWhere(
        'NOT EXISTS (SELECT 1 FROM content_svc.vocabulary_set_items i JOIN content_svc.vocabulary_sets s ON s.id = i.set_id WHERE i.vocabulary_id = v.id AND s.created_by IS NULL)',
      );

    if (staff && filter.sort === 'hard') {
      // Tỉ lệ sai trên mọi học viên; từ chưa ai học xếp cuối
      qb.addSelect(
        `(SELECT SUM(p.wrong_count)::float / NULLIF(SUM(p.wrong_count + p.correct_count), 0)
          FROM content_svc.user_vocabulary_progress p WHERE p.vocabulary_id = v.id)`,
        'wrong_rate',
      )
        .orderBy('wrong_rate', 'DESC', 'NULLS LAST')
        .addOrderBy('v.word', 'ASC');
      // join topic là ManyToOne (không nhân dòng) → offset/limit; skip/take bọc truy vấn con, mất alias sắp xếp
      qb.offset((page - 1) * limit).limit(limit);
    } else
      qb.orderBy('v.word', 'ASC')
        .skip((page - 1) * limit)
        .take(limit);

    const [data, total] = await qb.getManyAndCount();
    if (!staff) return paginate(data, total, page, limit);
    // Admin: số liệu học của từng từ (bao nhiêu học viên đang học, tỉ lệ trả lời sai)
    const stats = await this.wordLearningStats(data.map((v) => v.id));
    return paginate(
      data.map((v) => ({ ...v, learning: stats.get(v.id) ?? null })),
      total,
      page,
      limit,
    );
  }

  /** { learners, mastered, wrongRate } theo từ, từ bảng tiến độ của mọi học viên */
  private async wordLearningStats(ids: string[]) {
    if (ids.length === 0)
      return new Map<
        string,
        { learners: number; mastered: number; wrongRate: number | null }
      >();
    const rows: {
      id: string;
      learners: number;
      mastered: number;
      wrong_rate: number | null;
    }[] = await this.vocabRepo.manager.query(
      `SELECT p.vocabulary_id AS id, COUNT(DISTINCT p.user_id)::int AS learners,
           COUNT(*) FILTER (WHERE p.mastery_level = 'mastered')::int AS mastered,
           SUM(p.wrong_count)::float / NULLIF(SUM(p.wrong_count + p.correct_count), 0) AS wrong_rate
         FROM content_svc.user_vocabulary_progress p
         WHERE p.vocabulary_id = ANY($1)
         GROUP BY p.vocabulary_id`,
      [ids],
    );
    return new Map(
      rows.map((r) => [
        r.id,
        { learners: r.learners, mastered: r.mastered, wrongRate: r.wrong_rate },
      ]),
    );
  }

  /** Dải số liệu trang admin: tình trạng kho + mức độ học viên dùng kho */
  async adminStats() {
    const [r] = await this.vocabRepo.manager.query(
      `SELECT COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE v.review_status = 'pending')::int AS pending,
         COUNT(*) FILTER (WHERE v.audio_url IS NULL OR v.audio_url = '')::int AS "missingAudio",
         COUNT(*) FILTER (WHERE v.example_sentence IS NULL OR v.example_sentence = '')::int AS "missingExample",
         COUNT(*) FILTER (WHERE NOT EXISTS (
           SELECT 1 FROM content_svc.vocabulary_set_items i JOIN content_svc.vocabulary_sets s ON s.id = i.set_id
           WHERE i.vocabulary_id = v.id AND s.created_by IS NULL))::int AS "notInSet",
         (SELECT COUNT(DISTINCT p.user_id) FROM content_svc.user_vocabulary_progress p)::int AS learners,
         (SELECT COUNT(*) FROM content_svc.user_vocabulary_progress p WHERE p.mastery_level = 'mastered')::int AS mastered
       FROM content_svc.vocabulary v
       WHERE v.owner_id IS NULL AND v.deleted_at IS NULL`,
    );
    return r;
  }

  /**
   * Từ học viên tự lưu (sổ từ cá nhân) nhiều nhất mà kho chung chưa có: gợi ý admin bổ sung vào kho.
   */
  async popularSavedWords(limit = 20) {
    return this.vocabRepo.manager.query(
      `SELECT LOWER(v.word) AS key, MIN(v.word) AS word, COUNT(DISTINCT v.owner_id)::int AS learners,
         (ARRAY_AGG(v.meaning_vi ORDER BY v.created_at) FILTER (WHERE v.meaning_vi <> ''))[1] AS "meaningVi",
         (ARRAY_AGG(v.example_sentence ORDER BY v.created_at) FILTER (WHERE v.example_sentence <> ''))[1] AS "exampleSentence"
       FROM content_svc.vocabulary v
       WHERE v.owner_id IS NOT NULL AND v.deleted_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM content_svc.vocabulary b
                         WHERE b.owner_id IS NULL AND b.deleted_at IS NULL AND LOWER(b.word) = LOWER(v.word))
       GROUP BY LOWER(v.word)
       ORDER BY learners DESC, word ASC
       LIMIT $1`,
      [Math.min(Math.max(limit, 1), 100)],
    );
  }

  async findOneVocab(id: string, userId?: string, perms: string[] = []) {
    const vocab = await this.vocabRepo.findOne({
      where: { id },
      relations: { topic: true },
    });
    if (!vocab || !this.canSeeWord(vocab, userId, perms)) {
      throw new NotFoundException(`Không tìm thấy từ vựng ${id}`);
    }
    return vocab;
  }

  async updateVocab(id: string, dto: UpdateVocabularyDto) {
    const vocab = await this.vocabRepo.findOne({
      where: { id },
      relations: { topic: true },
    });
    if (!vocab) throw new NotFoundException(`Không tìm thấy từ vựng ${id}`);

    if (dto.topicId !== undefined) {
      const topic = await this.topicRepo.findOne({
        where: { id: dto.topicId },
      });
      if (!topic)
        throw new NotFoundException(`Không tìm thấy chủ đề ${dto.topicId}`);
      vocab.topic = topic;
    }

    const nextLanguage = dto.language ?? vocab.language;
    const nextLevel = dto.difficulty ?? vocab.difficulty;
    if (
      (dto.language !== undefined || dto.difficulty !== undefined) &&
      !levelFits(nextLanguage, nextLevel)
    )
      throw new BadRequestException(
        `Cấp độ ${nextLevel} không thuộc thang của ngôn ngữ ${nextLanguage}`,
      );

    const nextWord = dto.word?.trim() ?? vocab.word;
    const nextPos = dto.partOfSpeech ?? vocab.partOfSpeech;
    if (
      vocab.ownerId === null &&
      dedupeKey(nextWord, nextPos) !== dedupeKey(vocab.word, vocab.partOfSpeech)
    ) {
      const dup = await this.findBankDuplicates([
        { word: nextWord, partOfSpeech: nextPos },
      ]);
      if (dup.size > 0) {
        throw new ConflictException(
          `Từ "${nextWord}" (${nextPos ?? '—'}) đã có trong kho`,
        );
      }
    }

    Object.assign(vocab, {
      word: nextWord,
      language: dto.language ?? vocab.language,
      partOfSpeech: nextPos,
      pronunciation: dto.pronunciation ?? vocab.pronunciation,
      // null = gỡ audio (form sửa từ xoá trống ô audio)
      audioUrl: dto.audioUrl !== undefined ? dto.audioUrl : vocab.audioUrl,
      meaningVi: dto.meaningVi ?? vocab.meaningVi,
      meaningEn: dto.meaningEn ?? vocab.meaningEn,
      exampleSentence: dto.exampleSentence ?? vocab.exampleSentence,
      difficulty: dto.difficulty ?? vocab.difficulty,
      ...richDetails(dto),
      ...(dto.audioVariants !== undefined
        ? {
            audioVariants: audioVariants({
              ...vocab.audioVariants,
              ...dto.audioVariants,
            }),
          }
        : {}),
    });
    // Sửa phiên âm theo giọng: gộp vào phần đang có (null / rỗng = gỡ giọng đó); phiên âm chính đi theo giọng Mỹ
    if (dto.pronunciationVariants !== undefined) {
      vocab.pronunciationVariants = ipaVariants({
        ...vocab.pronunciationVariants,
        ...dto.pronunciationVariants,
      });
      if (dto.pronunciation === undefined)
        vocab.pronunciation =
          primaryIpa(vocab.pronunciationVariants) ?? vocab.pronunciation;
    }
    // Admin tải / gỡ audio chính → giọng chính trong audio_variants đi theo (không lệch với audio_url)
    if (dto.audioUrl !== undefined) {
      const primary = PRIMARY_ACCENT[vocab.language ?? 'en'] ?? 'us';
      vocab.audioVariants = audioVariants({
        ...vocab.audioVariants,
        [primary]: dto.audioUrl,
      });
    }

    return this.vocabRepo.save(vocab);
  }

  /** ai-svc ghi một giọng; giọng chính của ngôn ngữ (hoặc không ghi accent) thì cập nhật cả audio_url */
  async setAudioVariant(id: string, audioUrl: string, accent?: string) {
    const vocab = await this.vocabRepo.findOne({ where: { id } });
    if (!vocab) throw new NotFoundException(`Không tìm thấy từ vựng ${id}`);
    const primary = PRIMARY_ACCENT[vocab.language ?? 'en'] ?? 'us';
    const key = accent || primary;
    vocab.audioVariants = { ...(vocab.audioVariants ?? {}), [key]: audioUrl };
    if (key === primary) vocab.audioUrl = audioUrl;
    await this.vocabRepo.save(vocab);
    return { id, accent: key, primary: key === primary };
  }

  /** Mọi từ kho chung + giọng đang có (script ai-svc sinh bù giọng còn thiếu) */
  async audioStatus(limit = 1000) {
    return this.vocabRepo.manager.query(
      `SELECT id, word, language, audio_url AS "audioUrl", audio_variants AS "audioVariants"
       FROM content_svc.vocabulary
       WHERE owner_id IS NULL AND deleted_at IS NULL
       ORDER BY created_at
       LIMIT $1`,
      [Math.min(Math.max(limit, 1), 5000)],
    );
  }

  /** Mọi từ tiếng Anh của kho chung + phiên âm đang có (script ai-svc điền bù phiên âm Mỹ / Anh còn thiếu) */
  async pronunciationStatus(limit = 1000) {
    return this.vocabRepo.manager.query(
      `SELECT id, word, part_of_speech AS "partOfSpeech", pronunciation,
         pronunciation_variants AS "pronunciationVariants"
       FROM content_svc.vocabulary
       WHERE owner_id IS NULL AND deleted_at IS NULL AND language = 'en'
       ORDER BY created_at
       LIMIT $1`,
      [Math.min(Math.max(limit, 1), 5000)],
    );
  }

  /**
   * ai-svc ghi phiên âm theo giọng. Mặc định chỉ điền giọng còn trống (không đè phần admin đã soạn);
   * `overwrite` = true thì ghi đè giọng được gửi (sửa lại phiên âm sai hàng loạt).
   */
  async setPronunciationVariants(
    id: string,
    variants: Record<string, string | null>,
    overwrite = false,
  ) {
    const vocab = await this.vocabRepo.findOne({
      where: { id, ownerId: IsNull() },
    });
    if (!vocab) throw new NotFoundException(`Không tìm thấy từ vựng ${id}`);
    const incoming = ipaVariants(variants);
    const current = vocab.pronunciationVariants ?? {};
    const next = overwrite
      ? { ...current, ...incoming }
      : { ...incoming, ...current };
    vocab.pronunciationVariants = ipaVariants(next);
    vocab.pronunciation =
      primaryIpa(vocab.pronunciationVariants) ?? vocab.pronunciation;
    await this.vocabRepo.save(vocab);
    return { id, pronunciationVariants: vocab.pronunciationVariants };
  }

  /** Từ kho chung thiếu bản dịch ví dụ hoặc chưa có từ liên quan nào */
  async findMissingDetails(limit = 200) {
    return this.vocabRepo.manager.query(
      `SELECT id, word, part_of_speech AS "partOfSpeech", meaning_vi AS "meaningVi",
         example_sentence AS "exampleSentence", example_translation AS "exampleTranslation",
         (word_family = '[]' AND synonyms = '[]' AND antonyms = '[]' AND collocations = '[]') AS "noRelated"
       FROM content_svc.vocabulary
       WHERE owner_id IS NULL AND deleted_at IS NULL
         AND ((example_sentence <> '' AND example_translation IS NULL)
              OR (word_family = '[]' AND synonyms = '[]' AND antonyms = '[]' AND collocations = '[]'))
       ORDER BY created_at
       LIMIT $1`,
      [Math.min(Math.max(limit, 1), 500)],
    );
  }

  /** Chỉ điền ô đang trống (bản dịch null, danh sách rỗng) */
  async fillDetails(id: string, dto: UpdateVocabularyDto) {
    const vocab = await this.vocabRepo.findOne({
      where: { id, ownerId: IsNull() },
    });
    if (!vocab) throw new NotFoundException(`Không tìm thấy từ vựng ${id}`);
    const rich = richDetails(dto) as Partial<Vocabulary>;
    const filled: string[] = [];
    if (!vocab.exampleTranslation && rich.exampleTranslation) {
      vocab.exampleTranslation = rich.exampleTranslation;
      filled.push('exampleTranslation');
    }
    for (const k of [
      'wordFamily',
      'synonyms',
      'antonyms',
      'collocations',
    ] as const) {
      const next = rich[k] as unknown[] | undefined;
      if (!(vocab[k] as unknown[])?.length && next?.length) {
        (vocab as unknown as Record<string, unknown>)[k] = next;
        filled.push(k);
      }
    }
    if (filled.length) await this.vocabRepo.save(vocab);
    return { id, filled };
  }

  async reviewVocab(id: string, status: ReviewStatus) {
    const vocab = await this.vocabRepo.findOne({
      where: { id, ownerId: IsNull() },
    });
    if (!vocab) throw new NotFoundException(`Không tìm thấy từ vựng ${id}`);
    vocab.reviewStatus = status;
    return this.vocabRepo.save(vocab);
  }

  async bulkReview(ids: string[], status: ReviewStatus) {
    const res = await this.vocabRepo.update(
      { id: In(ids), ownerId: IsNull() },
      { reviewStatus: status },
    );
    return { updated: res.affected ?? 0, status };
  }

  async removeVocab(id: string) {
    const vocab = await this.vocabRepo.findOne({ where: { id } });
    if (!vocab) throw new NotFoundException(`Không tìm thấy từ vựng ${id}`);
    await this.vocabRepo.softDelete(id);
    return { message: 'Đã xóa từ vựng', id };
  }

  // ──────────────────────────────────────────────
  // QUYỀN XEM TỪ
  // ──────────────────────────────────────────────

  /** Từ kho chung đã duyệt, hoặc từ cá nhân của chính người xem. Staff xem được mọi từ kho chung. */
  private canSeeWord(v: Vocabulary, userId?: string, perms: string[] = []) {
    if (v.ownerId) return v.ownerId === userId;
    return v.reviewStatus === 'approved' || isStaff(perms);
  }

  /** Điều kiện SQL tương ứng canSeeWord cho học viên (alias `v`) */
  /**
   * Từ kho chung (đã duyệt, ≥ 4 ký tự) có mặt trong nội dung / phương án / đoạn văn của các câu cho trước,
   * xếp theo số câu chứa từ (FR-16: ôn từ của câu làm sai). Khớp nguyên từ, không phân biệt hoa thường.
   */
  async wordsInQuestions(ids: string[]) {
    const valid = [
      ...new Set(
        ids.filter((id) =>
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            id,
          ),
        ),
      ),
    ].slice(0, 200);
    if (!valid.length) return [];
    const rows: {
      id: string;
      word: string;
      part_of_speech: string | null;
      meaning_vi: string | null;
      n_questions: string;
    }[] = await this.vocabRepo.manager.query(
      `WITH txt AS (
         SELECT concat_ws(' ', q.content, p.content,
                  (SELECT string_agg(c.content, ' ') FROM content_svc.choices c WHERE c.question_id = q.id)) AS t
         FROM content_svc.questions q
         LEFT JOIN content_svc.passages p ON p.id = q.passage_id
         WHERE q.id = ANY($1::uuid[])
       )
       SELECT v.id, v.word, v.part_of_speech, v.meaning_vi, count(*) AS n_questions
       FROM content_svc.vocabulary v
       JOIN txt ON txt.t ~* ('\\m' || regexp_replace(v.word, '([.^$*+?()\\[\\]{}|\\\\-])', '\\\\\\1', 'g') || '\\M')
       WHERE v.owner_id IS NULL AND v.review_status = 'approved' AND length(v.word) >= 4
       GROUP BY v.id
       ORDER BY n_questions DESC, v.word
       LIMIT 30`,
      [valid],
    );
    return rows.map((r) => ({
      id: r.id,
      word: r.word,
      partOfSpeech: r.part_of_speech,
      meaningVi: r.meaning_vi,
      nQuestions: Number(r.n_questions),
    }));
  }

  private learnerVisibleSql(alias = 'v') {
    return `((${alias}.owner_id IS NULL AND ${alias}.review_status = 'approved') OR ${alias}.owner_id = :viewerId)`;
  }

  // ──────────────────────────────────────────────
  // HỌC & ÔN TẬP (SRS)
  // ──────────────────────────────────────────────

  private toCard(
    v: Vocabulary,
    p?: UserVocabularyProgress | null,
    withPreviews = false,
  ): VocabCard {
    const progress: CardProgress | null = p
      ? {
          masteryLevel: p.masteryLevel,
          intervalDays: p.intervalDays,
          nextReviewAt: p.nextReviewAt,
          lastReviewedAt: p.lastReviewedAt,
          correctCount: p.correctCount,
          wrongCount: p.wrongCount,
        }
      : null;
    return {
      ...v,
      isPersonal: !!v.ownerId,
      progress,
      ...(withPreviews
        ? {
            previews: previewLabels(
              p
                ? { intervalDays: p.intervalDays, easeFactor: p.easeFactor }
                : null,
            ),
          }
        : {}),
    };
  }

  /** Tiến độ của user cho các từ `vocabIds`, map theo id từ */
  private async progressMap(userId: string, vocabIds: string[]) {
    if (!userId || vocabIds.length === 0)
      return new Map<string, UserVocabularyProgress>();
    const rows = await this.userVocabProgressRepo
      .createQueryBuilder('p')
      .leftJoin('p.vocabulary', 'v')
      .addSelect('v.id')
      .where('p.user_id = :userId', { userId })
      .andWhere('v.id IN (:...ids)', { ids: vocabIds })
      .getMany();
    return new Map(rows.map((r) => [r.vocabulary.id, r]));
  }

  /**
   * Phiên học của một bộ: các từ đến hạn ôn (cũ nhất trước) + tối đa `newLimit` từ chưa học.
   * Ôn xong thì phiên trống; muốn luyện thêm dùng Trắc nghiệm / Gõ từ (không đẩy lịch ôn).
   */
  async getStudySession(
    setId: string,
    userId: string,
    perms: string[],
    newLimit = 20,
  ) {
    const { words, pm } = await this.loadSetWords(setId, userId, perms);
    const now = Date.now();
    const dueAt = (w: Vocabulary) =>
      pm.get(w.id)?.nextReviewAt?.getTime() ?? Infinity;

    const due = words
      .filter((w) => dueAt(w) <= now)
      .sort((a, b) => dueAt(a) - dueAt(b));
    const fresh = words.filter((w) => !pm.has(w.id));
    const cards = [...due, ...fresh.slice(0, newLimit)].map((w) =>
      this.toCard(w, pm.get(w.id), true),
    );

    return {
      setId,
      totalWords: words.length,
      dueCount: due.length,
      newCount: fresh.length,
      cards,
    };
  }

  /** Ôn tập hôm nay: mọi từ đến hạn của user, trên tất cả các bộ */
  async getDueVocabulary(userId: string, limit = 100) {
    const rows = await this.userVocabProgressRepo
      .createQueryBuilder('p')
      .innerJoinAndSelect('p.vocabulary', 'v')
      .leftJoinAndSelect('v.topic', 'topic')
      .where('p.user_id = :userId', { userId })
      .andWhere('p.next_review_at <= :now', { now: new Date() })
      .andWhere('v.deleted_at IS NULL')
      .andWhere(this.learnerVisibleSql('v'), { viewerId: userId })
      .orderBy('p.next_review_at', 'ASC')
      .take(limit)
      .getMany();

    return rows.map((p) => this.toCard(p.vocabulary, p, true));
  }

  async getMyStats(userId: string) {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [row] = await this.userVocabProgressRepo.manager.query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE p.mastery_level = 'mastered')::int AS mastered,
         COUNT(*) FILTER (WHERE p.mastery_level = 'reviewing')::int AS reviewing,
         COUNT(*) FILTER (WHERE p.mastery_level IN ('learning', 'new'))::int AS learning,
         COUNT(*) FILTER (WHERE p.next_review_at <= $2)::int AS "dueCount",
         COUNT(*) FILTER (WHERE p.last_reviewed_at >= $3)::int AS "reviewedToday"
       FROM content_svc.user_vocabulary_progress p
       JOIN content_svc.vocabulary v ON v.id = p.vocabulary_id AND v.deleted_at IS NULL
       WHERE p.user_id = $1
         AND ((v.owner_id IS NULL AND v.review_status = 'approved') OR v.owner_id = $1)`,
      [userId, new Date(), startOfToday],
    );
    return row;
  }

  async evaluateVocabulary(
    userId: string,
    vocabularyId: string,
    quality: SrsQuality,
    mode: StudyMode = 'flashcard',
  ) {
    const vocab = await this.vocabRepo.findOne({ where: { id: vocabularyId } });
    if (!vocab || !this.canSeeWord(vocab, userId)) {
      throw new NotFoundException(`Không tìm thấy từ vựng ${vocabularyId}`);
    }

    let progress = await this.userVocabProgressRepo.findOne({
      where: { userId, vocabulary: { id: vocabularyId } },
    });
    const now = new Date();

    if (!progress) {
      progress = this.userVocabProgressRepo.create({
        userId,
        vocabulary: vocab,
        masteryLevel: 'new',
        correctCount: 0,
        wrongCount: 0,
        easeFactor: 2.5,
        intervalDays: 0,
      });
    }

    if (quality === 'again') progress.wrongCount += 1;
    else progress.correctCount += 1;
    progress.lastReviewedAt = now;

    // Trắc nghiệm / gõ từ trả lời đúng một từ chưa đến hạn: chỉ ghi nhận lượt đúng
    const notDueYet =
      progress.id &&
      progress.nextReviewAt &&
      progress.nextReviewAt.getTime() > now.getTime();
    if (mode !== 'flashcard' && quality !== 'again' && notDueYet) {
      return this.userVocabProgressRepo.save(progress);
    }

    // 'Tôi đã biết từ này' chỉ có nghĩa với từ chưa từng ôn (chưa có tiến độ); từ đã có tiến độ tính như 'Dễ'
    // để không ai kéo lịch ôn dài của một từ cũ xuống 14 ngày
    const graded: SrsQuality =
      quality === 'known' && progress.id ? 'easy' : quality;
    const next = scheduleNext(
      progress.id
        ? {
            intervalDays: progress.intervalDays,
            easeFactor: progress.easeFactor,
          }
        : null,
      mode === 'flashcard' ? graded : quality === 'again' ? 'again' : 'good',
      now,
    );
    progress.intervalDays = next.intervalDays;
    progress.easeFactor = next.easeFactor;
    progress.nextReviewAt = next.nextReviewAt;
    progress.masteryLevel = next.masteryLevel;

    return this.userVocabProgressRepo.save(progress);
  }

  // ──────────────────────────────────────────────
  // TỪ CÁ NHÂN & LƯU NHANH
  // ──────────────────────────────────────────────

  private async getOrCreateNotebook(userId: string) {
    let set = await this.setRepo.findOne({
      where: { createdBy: userId, name: NOTEBOOK_SET_NAME },
      relations: { vocabularies: true },
    });
    if (!set) {
      set = this.setRepo.create({
        name: NOTEBOOK_SET_NAME,
        description: 'Từ bạn lưu khi xem lại bài làm',
        createdBy: userId,
        vocabularies: [],
      });
      await this.setRepo.save(set);
    }
    return set;
  }

  /**
   * Lưu nhanh: từ đã có trong kho chung (đã duyệt) thì dùng lại; chưa có thì dùng / tạo từ cá nhân
   * của học viên. Từ cá nhân không vào kho chung nên không cần duyệt.
   */
  async quickSaveVocabulary(dto: QuickSaveVocabDto, userId: string) {
    const word = dto.word.trim().replace(/\s+/g, ' ');
    const lower = word.toLowerCase();

    const candidates = await this.vocabRepo
      .createQueryBuilder('v')
      .leftJoinAndSelect('v.topic', 'topic')
      .where('LOWER(v.word) = :lower', { lower })
      .andWhere(this.learnerVisibleSql('v'), { viewerId: userId })
      .getMany();
    const pos = dto.partOfSpeech?.trim().toLowerCase();
    const bank = candidates.filter((c) => !c.ownerId);
    let vocab =
      bank.find((c) => pos && c.partOfSpeech?.toLowerCase() === pos) ??
      bank[0] ??
      candidates.find((c) => c.ownerId === userId) ??
      null;

    const source = vocab && !vocab.ownerId ? 'bank' : 'personal';
    if (!vocab) {
      // Có chi tiết kèm theo = thẻ do AI điền sẵn lúc học viên bôi đen từ
      const aiFilled = !!(
        dto.meaningEn ||
        dto.synonyms?.length ||
        dto.collocations?.length
      );
      vocab = await this.vocabRepo.save(
        this.vocabRepo.create({
          word,
          meaningVi: dto.meaningVi,
          meaningEn: dto.meaningEn?.trim() || undefined,
          partOfSpeech: dto.partOfSpeech,
          pronunciation:
            dto.pronunciation ??
            primaryIpa(ipaVariants(dto.pronunciationVariants)),
          pronunciationVariants: ipaVariants(dto.pronunciationVariants),
          exampleSentence: dto.exampleSentence,
          exampleTranslation: dto.exampleTranslation?.trim() || null,
          wordFamily: cleanRelatedWords(dto.wordFamily),
          synonyms: cleanRelatedWords(dto.synonyms),
          antonyms: cleanRelatedWords(dto.antonyms),
          collocations: cleanCollocations(dto.collocations),
          language: 'en',
          difficulty: dto.difficulty ?? 'B1',
          isAiGenerated: aiFilled,
          reviewStatus: 'approved',
          ownerId: userId,
          topic: null,
        }),
      );
    } else if (
      vocab.ownerId === userId &&
      ((!vocab.meaningVi && dto.meaningVi) ||
        (!vocab.exampleSentence && dto.exampleSentence))
    ) {
      // Lưu lại từ cá nhân đã có: chỉ bổ sung chỗ còn trống
      vocab.meaningVi ||= dto.meaningVi ?? vocab.meaningVi;
      vocab.exampleSentence ||= dto.exampleSentence ?? vocab.exampleSentence;
      await this.vocabRepo.save(vocab);
    }

    const notebook = await this.getOrCreateNotebook(userId);
    const alreadySaved = notebook.vocabularies.some((v) => v.id === vocab.id);
    if (!alreadySaved) {
      notebook.vocabularies.push(vocab);
      await this.setRepo.save(notebook);
    }

    return {
      vocab: this.toCard(vocab),
      setId: notebook.id,
      alreadySaved,
      source,
    };
  }

  async updatePersonalVocab(
    id: string,
    dto: UpdatePersonalVocabDto,
    userId: string,
  ) {
    const vocab = await this.vocabRepo.findOne({
      where: { id, ownerId: userId },
    });
    if (!vocab) throw new NotFoundException('Không tìm thấy từ cá nhân này');
    if (dto.meaningVi !== undefined) vocab.meaningVi = dto.meaningVi;
    if (dto.partOfSpeech !== undefined) vocab.partOfSpeech = dto.partOfSpeech;
    if (dto.pronunciation !== undefined)
      vocab.pronunciation = dto.pronunciation;
    if (dto.pronunciationVariants !== undefined) {
      vocab.pronunciationVariants = ipaVariants({
        ...vocab.pronunciationVariants,
        ...dto.pronunciationVariants,
      });
      if (dto.pronunciation === undefined)
        vocab.pronunciation =
          primaryIpa(vocab.pronunciationVariants) ?? vocab.pronunciation;
    }
    if (dto.exampleSentence !== undefined)
      vocab.exampleSentence = dto.exampleSentence;
    return this.vocabRepo.save(vocab);
  }

  // ──────────────────────────────────────────────
  // BỘ TỪ
  // ──────────────────────────────────────────────

  /** Bộ hệ thống: người soạn (vocabulary.manage). Bộ cá nhân: chủ sở hữu, hoặc người duyệt (vocabulary.review). */
  private assertCanManageSet(
    set: VocabularySet,
    userId: string,
    perms: string[],
  ) {
    const ok =
      set.createdBy === null
        ? isStaff(perms)
        : set.createdBy === userId || perms.includes('vocabulary.review');
    if (!ok)
      throw new ForbiddenException('Bạn không có quyền quản lý bộ từ vựng này');
  }

  async createSet(
    dto: CreateVocabSetDto,
    userId: string,
    perms: string[] = [],
  ) {
    if (!dto.name?.trim())
      throw new BadRequestException('Tên bộ từ không được để trống');
    const isSystem = isStaff(perms) && !!dto.isSystem;
    const set = this.setRepo.create({
      name: dto.name.trim(),
      description: dto.description,
      createdBy: isSystem ? null : userId,
      // Bộ hệ thống soạn xong mới xuất bản; bộ cá nhân dùng ngay
      status: isSystem ? 'draft' : 'published',
      groupName: isSystem ? dto.groupName?.trim() || null : null,
      language: dto.language ?? 'en',
      level: dto.level || null,
      sortOrder: dto.sortOrder ?? 0,
      sourceTestId: isSystem ? dto.sourceTestId || null : null,
      vocabularies: [],
    });
    await this.setRepo.save(set);
    if (dto.vocabularyIds?.length) {
      await this.addWordsToSet(set.id, dto.vocabularyIds, userId, perms);
    }
    return set;
  }

  /**
   * creatorMode: `me` = bộ của tôi, `system` = chỉ bộ hệ thống (trang admin), mặc định = hệ thống + của tôi.
   * Kèm số từ (người xem thấy được) và tiến độ của người xem trong từng bộ.
   */
  async findAllSets(
    userId?: string,
    creatorMode?: 'me' | 'all' | 'system',
    perms: string[] = [],
    sourceTestId?: string,
  ) {
    const viewer = userId ?? null;
    // Trang admin: staff xem mọi bộ hệ thống (cả nháp) và đếm cả từ chưa duyệt để quản lý
    const manage = creatorMode === 'system' && isStaff(perms);
    const system = manage
      ? 's.created_by IS NULL'
      : `(s.created_by IS NULL AND s.status = 'published')`;
    let scope: string;
    if (creatorMode === 'me' && viewer) scope = 's.created_by = $1';
    else if (creatorMode === 'system' || !viewer) scope = system;
    else scope = `(${system} OR s.created_by = $1)`;

    const visible = manage
      ? 'v.owner_id IS NULL'
      : `((v.owner_id IS NULL AND v.review_status = 'approved') OR v.owner_id = $1)`;

    const rows = await this.setRepo.manager.query(
      `SELECT s.id, s.name, s.description, s.created_by AS "createdBy",
         s.status, s.group_name AS "groupName", s.language, s.level, s.sort_order AS "sortOrder",
         s.source_test_id AS "sourceTestId", t.title AS "sourceTestTitle",
         (t.id IS NOT NULL AND ${measurementTestSql('t')}) AS "requiresAttempt",
         COUNT(v.id)::int AS "wordCount",
         COUNT(v.id) FILTER (WHERE v.review_status <> 'approved')::int AS "pendingCount",
         COUNT(v.id) FILTER (WHERE v.audio_url IS NULL OR v.audio_url = '')::int AS "missingAudioCount",
         COUNT(p.id)::int AS "learnedCount",
         COUNT(p.id) FILTER (WHERE p.mastery_level = 'mastered')::int AS "masteredCount",
         COUNT(p.id) FILTER (WHERE p.next_review_at <= $2)::int AS "dueCount"
       FROM content_svc.vocabulary_sets s
       LEFT JOIN content_svc.tests t ON t.id = s.source_test_id
       LEFT JOIN content_svc.vocabulary_set_items i ON i.set_id = s.id
       LEFT JOIN content_svc.vocabulary v
         ON v.id = i.vocabulary_id AND v.deleted_at IS NULL AND ${visible}
       LEFT JOIN content_svc.user_vocabulary_progress p
         ON p.vocabulary_id = v.id AND p.user_id = $1
       WHERE ${scope} ${sourceTestId ? 'AND s.source_test_id = $3' : ''}
       GROUP BY s.id, t.id
       ORDER BY s.group_name ASC NULLS LAST, s.sort_order ASC, s.name ASC`,
      sourceTestId ? [viewer, new Date(), sourceTestId] : [viewer, new Date()],
    );
    if (manage && rows.length) {
      // Admin: bao nhiêu học viên đã học ít nhất một từ của bộ, và bao nhiêu thẻ đã thuộc
      const learners: { id: string; learners: number; mastered: number }[] =
        await this.setRepo.manager.query(
          `SELECT i.set_id AS id, COUNT(DISTINCT p.user_id)::int AS learners,
           COUNT(*) FILTER (WHERE p.mastery_level = 'mastered')::int AS mastered
         FROM content_svc.vocabulary_set_items i
         JOIN content_svc.user_vocabulary_progress p ON p.vocabulary_id = i.vocabulary_id
         WHERE i.set_id = ANY($1)
         GROUP BY i.set_id`,
          [rows.map((r: { id: string }) => r.id)],
        );
      const by = new Map(learners.map((l) => [l.id, l]));
      for (const r of rows) {
        r.learnerCount = by.get(r.id)?.learners ?? 0;
        r.learnerMastered = by.get(r.id)?.mastered ?? 0;
      }
    }
    // Bộ từ của đề đo: học viên chưa nộp bài đề đó thì thấy bộ ở trạng thái khoá (không lộ đề)
    if (!manage) {
      const gated = rows.filter(
        (r: { requiresAttempt: boolean }) => r.requiresAttempt,
      );
      const done = await completedTests(
        viewer ?? undefined,
        gated.map((r: { sourceTestId: string }) => r.sourceTestId),
      );
      for (const r of rows)
        r.locked = !!r.requiresAttempt && !done.has(r.sourceTestId);
    }
    return rows;
  }

  /**
   * Từ trong bộ mà người xem thấy được + tiến độ của họ. Học viên chỉ thấy từ đã duyệt + từ cá nhân
   * của mình; staff thấy mọi từ kho chung (kèm trạng thái duyệt) để quản lý.
   */
  private async loadSetWords(
    id: string,
    userId?: string,
    perms: string[] = [],
  ) {
    const set = await this.setRepo.findOne({
      where: { id },
      relations: { vocabularies: { topic: true } },
    });
    if (!set) throw new NotFoundException(`Không tìm thấy bộ từ vựng ${id}`);
    if (set.createdBy === null && set.status !== 'published' && !isStaff(perms))
      throw new NotFoundException(`Không tìm thấy bộ từ vựng ${id}`);
    await this.assertTestDone(set, userId, perms);

    if (
      set.createdBy !== null &&
      set.createdBy !== userId &&
      !perms.includes('vocabulary.review')
    ) {
      throw new ForbiddenException(
        'Bạn không có quyền truy cập bộ từ vựng này',
      );
    }

    const staff = isStaff(perms);
    const words = set.vocabularies
      .filter((v) => (staff && !v.ownerId) || this.canSeeWord(v, userId))
      .sort((a, b) => a.word.localeCompare(b.word));
    const pm = userId
      ? await this.progressMap(
          userId,
          words.map((w) => w.id),
        )
      : new Map<string, UserVocabularyProgress>();
    return { set, words, pm };
  }

  async findOneSet(id: string, userId?: string, perms: string[] = []) {
    const { set, words, pm } = await this.loadSetWords(id, userId, perms);
    const canManage =
      !!userId &&
      (set.createdBy === null
        ? isStaff(perms)
        : set.createdBy === userId || perms.includes('vocabulary.review'));

    return {
      ...set,
      canManage,
      vocabularies: words.map((w) => this.toCard(w, pm.get(w.id))),
    };
  }

  async updateSet(
    id: string,
    dto: UpdateVocabSetDto,
    userId: string,
    perms: string[] = [],
  ) {
    const set = await this.setRepo.findOne({ where: { id } });
    if (!set) throw new NotFoundException(`Không tìm thấy bộ từ vựng ${id}`);
    this.assertCanManageSet(set, userId, perms);

    if (dto.name !== undefined) {
      if (!dto.name.trim())
        throw new BadRequestException('Tên bộ từ không được để trống');
      set.name = dto.name.trim();
    }
    if (dto.description !== undefined) set.description = dto.description;
    if (dto.language !== undefined && dto.language !== set.language) {
      // Bộ chỉ chứa từ cùng ngôn ngữ: đổi ngôn ngữ khi bộ còn từ ngôn ngữ cũ thì chặn
      const [{ n }] = await this.setRepo.manager.query(
        `SELECT COUNT(*)::int AS n FROM content_svc.vocabulary_set_items i
         JOIN content_svc.vocabulary v ON v.id = i.vocabulary_id AND v.deleted_at IS NULL
         WHERE i.set_id = $1 AND v.language <> $2`,
        [set.id, dto.language],
      );
      if (n > 0)
        throw new BadRequestException(
          `Bộ đang có ${n} từ ngôn ngữ khác; bỏ các từ đó khỏi bộ trước khi đổi ngôn ngữ.`,
        );
      set.language = dto.language;
    }
    if (dto.level !== undefined) set.level = dto.level || null;
    if (dto.sortOrder !== undefined) set.sortOrder = dto.sortOrder;
    if (set.createdBy === null) {
      if (dto.groupName !== undefined)
        set.groupName = dto.groupName?.trim() || null;
      if (dto.sourceTestId !== undefined)
        set.sourceTestId = dto.sourceTestId || null;
      if (dto.status === 'published' && set.status !== 'published')
        await this.assertPublishable(set.id);
      if (dto.status !== undefined) set.status = dto.status;
    }
    return this.setRepo.save(set);
  }

  /** Bộ từ của đề đo chỉ mở cho học viên đã nộp bài đề đó (staff luôn mở) */
  private async assertTestDone(
    set: VocabularySet,
    userId?: string,
    perms: string[] = [],
  ) {
    if (!set.sourceTestId || isStaff(perms)) return;
    const [t] = await this.setRepo.manager.query(
      `SELECT t.title, ${measurementTestSql('t')} AS measurement FROM content_svc.tests t WHERE t.id = $1`,
      [set.sourceTestId],
    );
    if (!t?.measurement) return;
    const done = await completedTests(userId, [set.sourceTestId]);
    if (!done.has(set.sourceTestId))
      throw new ForbiddenException(
        `Làm đề "${t.title}" rồi mới học được bộ từ này.`,
      );
  }

  /** Bộ hệ thống chỉ xuất bản khi có từ, mọi từ đã duyệt và có audio (học viên học ngay được) */
  private async assertPublishable(id: string) {
    const [r] = await this.setRepo.manager.query(
      `SELECT COUNT(v.id)::int AS total,
         COUNT(v.id) FILTER (WHERE v.review_status <> 'approved')::int AS pending,
         COUNT(v.id) FILTER (WHERE v.audio_url IS NULL OR v.audio_url = '')::int AS "noAudio"
       FROM content_svc.vocabulary_set_items i
       JOIN content_svc.vocabulary v ON v.id = i.vocabulary_id AND v.deleted_at IS NULL
       WHERE i.set_id = $1`,
      [id],
    );
    const problems = [
      r.total === 0 && 'bộ chưa có từ nào',
      r.pending > 0 && `${r.pending} từ chưa duyệt`,
      r.noAudio > 0 && `${r.noAudio} từ chưa có audio`,
    ].filter(Boolean);
    if (problems.length)
      throw new BadRequestException(
        `Chưa xuất bản được: ${problems.join(', ')}.`,
      );
  }

  /** Duyệt mọi từ đang chờ duyệt trong một bộ hệ thống (sinh bằng AI vào bộ rồi duyệt cả bộ) */
  async approvePendingInSet(id: string) {
    const set = await this.setRepo.findOne({ where: { id } });
    if (!set || set.createdBy !== null)
      throw new NotFoundException(`Không tìm thấy bộ từ vựng hệ thống ${id}`);
    const res = await this.setRepo.manager.query(
      `UPDATE content_svc.vocabulary v SET review_status = 'approved'
       FROM content_svc.vocabulary_set_items i
       WHERE i.set_id = $1 AND v.id = i.vocabulary_id
         AND v.owner_id IS NULL AND v.deleted_at IS NULL AND v.review_status = 'pending'`,
      [id],
    );
    return { approved: Array.isArray(res) ? (res[1] ?? 0) : 0 };
  }

  async removeSet(id: string, userId: string, perms: string[] = []) {
    const set = await this.setRepo.findOne({ where: { id } });
    if (!set) throw new NotFoundException(`Không tìm thấy bộ từ vựng ${id}`);
    this.assertCanManageSet(set, userId, perms);

    await this.setRepo.remove(set);
    return { message: 'Đã xóa bộ từ vựng', id };
  }

  /**
   * Bộ hệ thống nhận từ kho chung đã duyệt hoặc đang chờ duyệt (học viên chỉ thấy từ đã duyệt; bộ chỉ
   * xuất bản khi mọi từ đã duyệt). Bộ cá nhân nhận từ kho chung đã duyệt hoặc từ cá nhân của chủ bộ.
   */
  async addWordsToSet(
    id: string,
    vocabIds: string[],
    userId: string,
    perms: string[] = [],
  ) {
    const set = await this.setRepo.findOne({
      where: { id },
      relations: { vocabularies: true },
    });
    if (!set) throw new NotFoundException(`Không tìm thấy bộ từ vựng ${id}`);
    this.assertCanManageSet(set, userId, perms);

    const ids = [...new Set(vocabIds)];
    const words = await this.vocabRepo.findBy({ id: In(ids) });
    if (words.length !== ids.length) {
      throw new BadRequestException('Một hoặc nhiều từ vựng không tồn tại');
    }

    const allowed = (v: Vocabulary) =>
      set.createdBy === null
        ? !v.ownerId && v.reviewStatus !== 'rejected'
        : (!v.ownerId && v.reviewStatus === 'approved') ||
          v.ownerId === set.createdBy;
    if (set.createdBy === null) {
      const other = words.filter(
        (w) => (w.language ?? 'en') !== (set.language ?? 'en'),
      );
      if (other.length > 0)
        throw new BadRequestException(
          `Bộ "${set.name}" là bộ ${set.language}, không nhận từ ngôn ngữ khác: ${other.map((w) => w.word).join(', ')}`,
        );
    }
    const rejected = words.filter((w) => !allowed(w));
    if (rejected.length > 0) {
      throw new BadRequestException(
        set.createdBy === null
          ? `Không thêm được từ đã bị từ chối: ${rejected.map((w) => w.word).join(', ')}`
          : `Chỉ thêm được từ đã duyệt. Chưa duyệt: ${rejected.map((w) => w.word).join(', ')}`,
      );
    }

    const existingIds = new Set(set.vocabularies.map((v) => v.id));
    const newWords = words.filter((w) => !existingIds.has(w.id));
    if (newWords.length > 0) {
      set.vocabularies = [...set.vocabularies, ...newWords];
      await this.setRepo.save(set);
    }

    return {
      success: true,
      added: newWords.length,
      message: `Đã thêm ${newWords.length} từ vựng mới vào bộ`,
    };
  }

  async removeWordFromSet(
    id: string,
    vocabId: string,
    userId: string,
    perms: string[] = [],
  ) {
    const set = await this.setRepo.findOne({
      where: { id },
      relations: { vocabularies: true },
    });
    if (!set) throw new NotFoundException(`Không tìm thấy bộ từ vựng ${id}`);
    this.assertCanManageSet(set, userId, perms);

    const before = set.vocabularies.length;
    set.vocabularies = set.vocabularies.filter((v) => v.id !== vocabId);
    if (set.vocabularies.length !== before) await this.setRepo.save(set);

    return { success: true, message: 'Đã xóa từ vựng khỏi bộ' };
  }
}
