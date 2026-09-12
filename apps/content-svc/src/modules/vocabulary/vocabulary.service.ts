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

@Injectable()
export class VocabularyService {
  constructor(
    @InjectRepository(Vocabulary)
    private readonly vocabRepo: Repository<Vocabulary>,
    @InjectRepository(VocabularySet)
    private readonly setRepo: Repository<VocabularySet>,
    @InjectRepository(VocabTopic)
    private readonly topicRepo: Repository<VocabTopic>,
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
