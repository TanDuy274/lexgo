import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Vocabulary } from './entities/vocabulary.entity';
import { VocabularySet } from './entities/vocabulary-set.entity';
import { VocabTopic } from '../taxonomy/entities/vocab-topic.entity';
import { CreateVocabularyDto } from './dto/create-vocabulary.dto';
import { UpdateVocabularyDto } from './dto/update-vocabulary.dto';
import { VocabularyFilterDto } from './dto/vocabulary-filter.dto';
import { CreateVocabSetDto } from './dto/create-vocab-set.dto';
import { UpdateVocabSetDto } from './dto/update-vocab-set.dto';
import { paginate } from '../../common/dto/pagination.dto';

import { UserVocabularyProgress } from './entities/user-vocabulary-progress.entity';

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
  // VOCABULARY CRUD
  // ──────────────────────────────────────────────

  async createVocab(dto: CreateVocabularyDto) {
    const topic = await this.topicRepo.findOne({ where: { id: dto.topicId } });
    if (!topic) throw new NotFoundException(`VocabTopic ${dto.topicId} not found`);

    const vocab = this.vocabRepo.create({
      word: dto.word,
      language: dto.language ?? 'en',
      partOfSpeech: dto.partOfSpeech,
      pronunciation: dto.pronunciation,
      audioUrl: dto.audioUrl,
      meaningVi: dto.meaningVi,
      meaningEn: dto.meaningEn,
      exampleSentence: dto.exampleSentence,
      topic,
      difficulty: dto.difficulty,
      isAiGenerated: false,
      reviewStatus: 'pending',
    });

    return this.vocabRepo.save(vocab);
  }

  async batchCreate(dtos: CreateVocabularyDto[]) {
    if (!dtos || dtos.length === 0) {
      return { total: 0, inserted: 0, skipped: 0, skippedWords: [] };
    }

    // 1. Get all unique words from incoming DTOs (case-insensitive for comparison)
    const incomingWords = [...new Set(dtos.map(d => d.word.trim()))];
    
    // 2. Query DB to find which of these words already exist (case-insensitive)
    const existingVocabs = await this.vocabRepo
      .createQueryBuilder('v')
      .where('LOWER(v.word) IN (:...words)', { words: incomingWords.map(w => w.toLowerCase()) })
      .getMany();
    
    const existingWordsLower = new Set(existingVocabs.map(v => v.word.toLowerCase()));

    // 3. Filter DTOs
    const dtosToInsert: CreateVocabularyDto[] = [];
    const skippedWords: string[] = [];

    for (const dto of dtos) {
      const wordLower = dto.word.trim().toLowerCase();
      if (existingWordsLower.has(wordLower)) {
        skippedWords.push(dto.word);
      } else {
        dtosToInsert.push(dto);
      }
    }

    if (dtosToInsert.length === 0) {
      return { total: dtos.length, inserted: 0, skipped: skippedWords.length, skippedWords };
    }

    // 4. Resolve topics
    const topicIds = [...new Set(dtosToInsert.map(d => d.topicId))];
    const topics = await this.topicRepo.findBy({ id: In(topicIds) });
    const topicMap = new Map(topics.map(t => [t.id, t]));

    // 5. Create entities
    const newEntities = dtosToInsert.map(dto => {
      const topic = topicMap.get(dto.topicId);
      if (!topic) throw new NotFoundException(`VocabTopic ${dto.topicId} not found`);

      return this.vocabRepo.create({
        word: dto.word.trim(),
        language: dto.language ?? 'en',
        partOfSpeech: dto.partOfSpeech,
        pronunciation: dto.pronunciation,
        audioUrl: dto.audioUrl,
        meaningVi: dto.meaningVi,
        meaningEn: dto.meaningEn,
        exampleSentence: dto.exampleSentence,
        topic,
        difficulty: dto.difficulty,
        isAiGenerated: true, // Auto generated via batch
        reviewStatus: 'pending', // Requires admin review
      });
    });

    // 6. Save in chunks to avoid large query parameters issue
    await this.vocabRepo.save(newEntities, { chunk: 50 });

    return {
      total: dtos.length,
      inserted: newEntities.length,
      skipped: skippedWords.length,
      skippedWords,
      createdIds: newEntities.map(e => e.id),
      createdItems: newEntities.map(e => ({ id: e.id, word: e.word }))
    };
  }

  async getExistingWords(topicId?: number) {
    const qb = this.vocabRepo.createQueryBuilder('v').select('v.word');
    if (topicId) {
      qb.where('v.topic_id = :topicId', { topicId });
    }
    const results = await qb.getMany();
    return results.map(r => r.word);
  }

  async findAllVocab(filter: VocabularyFilterDto, userRoles: string[] = []) {
    const { page = 1, limit = 20 } = filter;
    const isPrivileged = userRoles.includes('admin') || userRoles.includes('content_manager');

    const qb = this.vocabRepo
      .createQueryBuilder('v')
      .leftJoinAndSelect('v.topic', 'topic');

    // Phân quyền review status
    if (!isPrivileged) {
      qb.andWhere('v.reviewStatus = :status', { status: 'approved' });
    } else if (filter.reviewStatus) {
      qb.andWhere('v.reviewStatus = :status', { status: filter.reviewStatus });
    }

    if (filter.topicId) {
      qb.andWhere('topic.id = :topicId', { topicId: filter.topicId });
    }
    if (filter.difficulty) {
      qb.andWhere('v.difficulty = :diff', { diff: filter.difficulty });
    }
    if (filter.partOfSpeech) {
      qb.andWhere('v.partOfSpeech = :pos', { pos: filter.partOfSpeech });
    }
    if (filter.search) {
      qb.andWhere(
        '(v.word ILIKE :search OR v.meaningVi ILIKE :search OR v.meaningEn ILIKE :search)',
        { search: `%${filter.search}%` },
      );
    }
    if (filter.language) {
      qb.andWhere('v.language = :lang', { lang: filter.language });
    }
    if (filter.missingAudio === 'true') {
      qb.andWhere('(v.audioUrl IS NULL OR v.audioUrl = \'\')');
    }

    qb.orderBy('v.word', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await qb.getManyAndCount();
    return paginate(data, total, page, limit);
  }

  async findOneVocab(id: string, userRoles: string[] = []) {
    const vocab = await this.vocabRepo.findOne({
      where: { id },
      relations: { topic: true },
    });
    if (!vocab) throw new NotFoundException(`Vocabulary ${id} not found`);

    const isPrivileged = userRoles.includes('admin') || userRoles.includes('content_manager');
    if (!isPrivileged && vocab.reviewStatus !== 'approved') {
      throw new NotFoundException(`Vocabulary ${id} not found`);
    }

    return vocab;
  }

  async updateVocab(id: string, dto: UpdateVocabularyDto) {
    const vocab = await this.vocabRepo.findOne({ where: { id }, relations: { topic: true } });
    if (!vocab) throw new NotFoundException(`Vocabulary ${id} not found`);

    if (dto.topicId !== undefined) {
      const topic = await this.topicRepo.findOne({ where: { id: dto.topicId } });
      if (!topic) throw new NotFoundException(`VocabTopic ${dto.topicId} not found`);
      vocab.topic = topic;
    }

    Object.assign(vocab, {
      word:            dto.word            ?? vocab.word,
      language:        dto.language        ?? vocab.language,
      partOfSpeech:    dto.partOfSpeech    ?? vocab.partOfSpeech,
      pronunciation:   dto.pronunciation   ?? vocab.pronunciation,
      audioUrl:        dto.audioUrl        ?? vocab.audioUrl,
      meaningVi:       dto.meaningVi       ?? vocab.meaningVi,
      meaningEn:       dto.meaningEn       ?? vocab.meaningEn,
      exampleSentence: dto.exampleSentence ?? vocab.exampleSentence,
      difficulty:      dto.difficulty      ?? vocab.difficulty,
    });

    return this.vocabRepo.save(vocab);
  }

  async reviewVocab(id: string, status: 'pending' | 'approved' | 'rejected') {
    const vocab = await this.vocabRepo.findOne({ where: { id } });
    if (!vocab) throw new NotFoundException(`Vocabulary ${id} not found`);

    vocab.reviewStatus = status;
    return this.vocabRepo.save(vocab);
  }

  async removeVocab(id: string) {
    const vocab = await this.vocabRepo.findOne({ where: { id } });
    if (!vocab) throw new NotFoundException(`Vocabulary ${id} not found`);

    await this.vocabRepo.softDelete(id);
    return { message: 'Vocabulary word deleted successfully', id };
  }

  // ──────────────────────────────────────────────
  // SPACED REPETITION (SRS)
  // ──────────────────────────────────────────────

  async getDueVocabulary(userId: string) {
    const now = new Date();
    
    // Find all progress entries for this user where nextReviewAt is null (new) or <= now (due)
    const dueProgresses = await this.userVocabProgressRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.vocabulary', 'v')
      .where('p.user_id = :userId', { userId })
      .andWhere('(p.next_review_at IS NULL OR p.next_review_at <= :now)', { now })
      .orderBy('p.next_review_at', 'ASC', 'NULLS FIRST')
      .take(50) // Limit to 50 due cards per session
      .getMany();

    return dueProgresses.map((p) => p.vocabulary);
  }

  async getMyStats(userId: string) {
    const stats = await this.userVocabProgressRepo
      .createQueryBuilder('p')
      .select('p.masteryLevel', 'level')
      .addSelect('COUNT(p.id)', 'count')
      .where('p.user_id = :userId', { userId })
      .groupBy('p.masteryLevel')
      .getRawMany();

    const result = { total: 0, mastered: 0, reviewing: 0, learning: 0, new: 0 };
    for (const row of stats) {
      const count = parseInt(row.count, 10);
      result.total += count;
      if (row.level === 'mastered') result.mastered = count;
      else if (row.level === 'reviewing') result.reviewing = count;
      else if (row.level === 'learning') result.learning = count;
      else if (row.level === 'new') result.new = count;
    }
    return result;
  }

  async evaluateVocabulary(userId: string, vocabularyId: string, quality: 'again' | 'hard' | 'good' | 'easy') {
    const vocab = await this.vocabRepo.findOne({ where: { id: vocabularyId } });
    if (!vocab) throw new NotFoundException(`Vocabulary ${vocabularyId} not found`);

    let progress = await this.userVocabProgressRepo.findOne({
      where: { userId, vocabulary: { id: vocabularyId } },
    });

    if (!progress) {
      progress = this.userVocabProgressRepo.create({
        userId,
        vocabulary: vocab,
        masteryLevel: 'learning',
        correctCount: 0,
        wrongCount: 0,
      });
    }

    const now = new Date();

    let q = 0;
    switch (quality) {
      case 'again':
        q = 0;
        progress.wrongCount += 1;
        progress.masteryLevel = 'learning';
        break;
      case 'hard':
        q = 3;
        progress.correctCount += 1;
        progress.masteryLevel = 'reviewing';
        break;
      case 'good':
        q = 4;
        progress.correctCount += 1;
        progress.masteryLevel = progress.correctCount > 3 ? 'mastered' : 'reviewing';
        break;
      case 'easy':
        q = 5;
        progress.correctCount += 1;
        progress.masteryLevel = 'mastered';
        break;
    }

    if (progress.easeFactor === undefined) progress.easeFactor = 2.5;
    if (progress.intervalDays === undefined) progress.intervalDays = 0;

    if (q < 3) {
      progress.intervalDays = 1;
    } else {
      if (progress.intervalDays === 0) {
        progress.intervalDays = 1;
      } else if (progress.intervalDays === 1) {
        progress.intervalDays = 6;
      } else {
        progress.intervalDays = Math.round(progress.intervalDays * progress.easeFactor);
      }
    }

    progress.easeFactor = progress.easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
    if (progress.easeFactor < 1.3) progress.easeFactor = 1.3;

    progress.lastReviewedAt = now;
    progress.nextReviewAt = new Date(now.getTime() + progress.intervalDays * 24 * 60 * 60 * 1000);

    return this.userVocabProgressRepo.save(progress);
  }

  // ──────────────────────────────────────────────
  // QUICK SAVE
  // ──────────────────────────────────────────────

  async quickSaveVocabulary(dto: import('./dto/quick-save-vocab.dto').QuickSaveVocabDto, userId: string) {
    // 1. Find or Create "Sổ tay lưu trữ" set for this user
    let defaultSet = await this.setRepo.findOne({
      where: { createdBy: userId as any, name: 'Sổ tay lưu trữ' },
      relations: { vocabularies: true },
    });

    if (!defaultSet) {
      defaultSet = this.setRepo.create({
        name: 'Sổ tay lưu trữ',
        description: 'Bộ từ vựng lưu trữ tự động',
        createdBy: userId as any,
        vocabularies: [],
      });
      await this.setRepo.save(defaultSet);
    }

    // 2. Check if the word already exists in the system
    let vocab = await this.vocabRepo.findOne({
      where: { word: dto.word.trim().toLowerCase() },
    });

    if (!vocab) {
      // Create new vocab entry
      const defaultTopic = await this.topicRepo.findOne({ where: {} });
      vocab = this.vocabRepo.create({
        word: dto.word.trim().toLowerCase(),
        meaningVi: dto.meaningVi,
        partOfSpeech: dto.partOfSpeech,
        pronunciation: dto.pronunciation,
        exampleSentence: dto.exampleSentence,
        language: 'en',
        difficulty: 'B1',
        isAiGenerated: false,
        reviewStatus: 'approved',
        topic: defaultTopic ?? undefined,
      });
      await this.vocabRepo.save(vocab);
    }

    // 3. Add to the set
    const existingIds = new Set(defaultSet.vocabularies.map((v) => v.id));
    if (!existingIds.has(vocab.id)) {
      defaultSet.vocabularies.push(vocab);
      await this.setRepo.save(defaultSet);
    }

    return { success: true, message: 'Saved to Quick Save set', vocab, setId: defaultSet.id };
  }

  // ──────────────────────────────────────────────
  // VOCABULARY SETS CRUD
  // ──────────────────────────────────────────────

  async createSet(dto: CreateVocabSetDto, userId: string, userRoles: string[] = []) {
    let vocabularies: Vocabulary[] = [];
    if (dto.vocabularyIds && dto.vocabularyIds.length > 0) {
      vocabularies = await this.vocabRepo.findBy({ id: In(dto.vocabularyIds) });
    }

    const isPrivileged = userRoles.includes('admin') || userRoles.includes('content_manager');
    const createdBy = (isPrivileged && dto.isSystem) ? null : userId;

    const set = this.setRepo.create({
      name: dto.name,
      description: dto.description,
      createdBy: createdBy as any,
      vocabularies,
    });

    return this.setRepo.save(set);
  }

  async findAllSets(userId?: string, creatorMode?: 'me' | 'all') {
    const qb = this.setRepo.createQueryBuilder('s');

    if (creatorMode === 'me' && userId) {
      qb.where('s.createdBy = :userId', { userId });
    } else {
      // Hệ thống + của user đó
      qb.where('s.createdBy IS NULL');
      if (userId) {
        qb.orWhere('s.createdBy = :userId', { userId });
      }
    }

    qb.addSelect((subQuery) => {
      return subQuery
        .select('COUNT(vsi.vocabulary_id)', 'count')
        .from('vocabulary_set_items', 'vsi')
        .where('vsi.set_id = s.id');
    }, 'wordCount');

    qb.orderBy('s.name', 'ASC');
    
    const { entities, raw } = await qb.getRawAndEntities();
    return entities.map((entity) => {
      const match = raw.find((r) => r.s_id === entity.id);
      return {
        ...entity,
        wordCount: match ? parseInt(match.wordCount || match.wordcount || '0', 10) : 0,
      };
    });
  }

  async findAllInternalSets() {
    // Only return system sets for AI to use
    return this.setRepo.createQueryBuilder('s')
      .where('s.createdBy IS NULL')
      .orderBy('s.name', 'ASC')
      .getMany();
  }

  async findOneSet(id: string, userId?: string, userRoles: string[] = []) {
    const set = await this.setRepo.findOne({
      where: { id },
      relations: { vocabularies: { topic: true } },
    });
    if (!set) throw new NotFoundException(`VocabularySet ${id} not found`);

    const isPrivileged = userRoles.includes('admin') || userRoles.includes('content_manager');
    const isOwner = set.createdBy === userId;

    // Chỉ cho phép xem nếu là set hệ thống (createdBy is null) HOẶC chủ sở hữu HOẶC admin
    if (set.createdBy !== null && !isOwner && !isPrivileged) {
      throw new ForbiddenException('Bạn không có quyền truy cập bộ từ vựng này');
    }

    return set;
  }

  async updateSet(id: string, dto: UpdateVocabSetDto, userId: string, userRoles: string[] = []) {
    const set = await this.setRepo.findOne({ where: { id } });
    if (!set) throw new NotFoundException(`VocabularySet ${id} not found`);

    const isPrivileged = userRoles.includes('admin');
    if (set.createdBy !== userId && !isPrivileged) {
      throw new ForbiddenException('Bạn không có quyền chỉnh sửa bộ từ vựng này');
    }

    if (dto.name !== undefined) set.name = dto.name;
    if (dto.description !== undefined) set.description = dto.description;

    return this.setRepo.save(set);
  }

  async removeSet(id: string, userId: string, userRoles: string[] = []) {
    const set = await this.setRepo.findOne({ where: { id } });
    if (!set) throw new NotFoundException(`VocabularySet ${id} not found`);

    const isPrivileged = userRoles.includes('admin');
    if (set.createdBy !== userId && !isPrivileged) {
      throw new ForbiddenException('Bạn không có quyền xóa bộ từ vựng này');
    }

    await this.setRepo.remove(set);
    return { message: 'VocabularySet deleted successfully', id };
  }

  async addWordsToSet(id: string, vocabIds: string[], userId: string, userRoles: string[] = []) {
    const set = await this.setRepo.findOne({
      where: { id },
      relations: { vocabularies: true },
    });
    if (!set) throw new NotFoundException(`VocabularySet ${id} not found`);

    const isPrivileged = userRoles.includes('admin') || userRoles.includes('content_manager');
    if (set.createdBy !== null && set.createdBy !== userId && !isPrivileged) {
      throw new ForbiddenException('Bạn không có quyền quản lý bộ từ vựng này');
    }

    const wordsToAdd = await this.vocabRepo.findBy({ id: In(vocabIds) });
    if (wordsToAdd.length !== vocabIds.length) {
      throw new BadRequestException('Một hoặc nhiều Vocabulary ID không tồn tại');
    }

    const existingIds = new Set(set.vocabularies.map(v => v.id));
    const newWords = wordsToAdd.filter(w => !existingIds.has(w.id));

    if (newWords.length > 0) {
      set.vocabularies = [...set.vocabularies, ...newWords];
      await this.setRepo.save(set);
    }

    return { success: true, message: `Đã thêm ${newWords.length} từ vựng mới vào bộ` };
  }

  async removeWordFromSet(id: string, vocabId: string, userId: string, userRoles: string[] = []) {
    const set = await this.setRepo.findOne({
      where: { id },
      relations: { vocabularies: true },
    });
    if (!set) throw new NotFoundException(`VocabularySet ${id} not found`);

    const isPrivileged = userRoles.includes('admin') || userRoles.includes('content_manager');
    if (set.createdBy !== null && set.createdBy !== userId && !isPrivileged) {
      throw new ForbiddenException('Bạn không có quyền quản lý bộ từ vựng này');
    }

    const initialLength = set.vocabularies.length;
    set.vocabularies = set.vocabularies.filter(v => v.id !== vocabId);
    
    if (set.vocabularies.length !== initialLength) {
      await this.setRepo.save(set);
    }

    return { success: true, message: 'Đã xóa từ vựng khỏi bộ' };
  }
}
