import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { nextItemCode } from '../questions/item-code';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Passage } from '../questions/entities/passage.entity';
import { Part } from '../taxonomy/entities/part.entity';
import { PassageType } from '../taxonomy/entities/passage-type.entity';
import { Question } from '../questions/entities/question.entity';
import { CreatePassageDto } from './dto/create-passage.dto';
import { UpdatePassageDto } from './dto/update-passage.dto';
import { ReviewQuestionDto } from '../questions/dto/review-question.dto';
import { PaginationDto, paginate } from '../../common/dto/pagination.dto';

@Injectable()
export class PassagesService {
  constructor(
    @InjectRepository(Passage)
    private readonly passageRepo: Repository<Passage>,
    @InjectRepository(Part)
    private readonly partRepo: Repository<Part>,
    @InjectRepository(PassageType)
    private readonly passageTypeRepo: Repository<PassageType>,
    @InjectRepository(Question)
    private readonly questionRepo: Repository<Question>,
  ) {}

  async create(dto: CreatePassageDto) {
    const part = await this.partRepo.findOne({ where: { id: dto.partId } });
    if (!part) throw new NotFoundException(`Part ${dto.partId} not found`);

    const type = await this.passageTypeRepo.findOne({
      where: { id: dto.typeId },
    });
    if (!type)
      throw new NotFoundException(`PassageType ${dto.typeId} not found`);

    const passage = this.passageRepo.create({
      part,
      type,
      content: dto.content,
      audioUrl: dto.audioUrl,
      transcript: dto.transcript,
      imageUrl: dto.imageUrl,
      source: 'manual',
      code: await nextItemCode(this.passageRepo.manager, part.code),
    });
    return this.passageRepo.save(passage);
  }

  async findAll(partId?: number, typeId?: number, pagination?: PaginationDto) {
    const page = pagination?.page ?? 1;
    const limit = pagination?.limit ?? 20;

    const qb = this.passageRepo
      .createQueryBuilder('passage')
      .leftJoinAndSelect('passage.part', 'part')
      .leftJoinAndSelect('passage.type', 'type');

    if (partId) qb.andWhere('part.id = :partId', { partId });
    if (typeId) qb.andWhere('type.id = :typeId', { typeId });

    qb.orderBy('passage.createdAt', 'DESC')
      .addOrderBy('passage.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await qb.getManyAndCount();

    if (data.length > 0) {
      const passageIds = data.map((p) => p.id);
      const questions = await this.questionRepo.find({
        where: { passage: { id: In(passageIds) } },
        select: { id: true, reviewStatus: true, passage: { id: true } },
        relations: { passage: true },
      });

      for (const p of data) {
        const qs = questions.filter((q) => q.passage?.id === p.id);
        (p as any).questionCount = qs.length;
        if (qs.length === 0) {
          (p as any).reviewStatus = 'approved'; // Default to approved if no questions
        } else if (qs.some((q) => q.reviewStatus === 'pending')) {
          (p as any).reviewStatus = 'pending';
        } else if (qs.some((q) => q.reviewStatus === 'rejected')) {
          (p as any).reviewStatus = 'rejected';
        } else {
          (p as any).reviewStatus = 'approved';
        }
      }
    }

    return paginate(data, total, page, limit);
  }

  async findOne(id: string) {
    const passage = await this.passageRepo.findOne({
      where: { id },
      relations: { part: true, type: true },
    });
    if (!passage) throw new NotFoundException(`Passage ${id} not found`);

    // Lấy danh sách câu hỏi thuộc passage
    const questions = await this.questionRepo.find({
      where: { passage: { id } },
      relations: { questionType: true, part: true, choices: true },
      order: { createdAt: 'ASC' },
    });

    let reviewStatus = 'approved';
    if (questions.length > 0) {
      if (questions.some((q) => q.reviewStatus === 'pending')) {
        reviewStatus = 'pending';
      } else if (questions.some((q) => q.reviewStatus === 'rejected')) {
        reviewStatus = 'rejected';
      }
    }

    return {
      ...passage,
      questions,
      reviewStatus,
      questionCount: questions.length,
    };
  }

  async update(id: string, dto: UpdatePassageDto) {
    const passage = await this.findOne(id);

    if (dto.partId !== undefined) {
      const part = await this.partRepo.findOne({ where: { id: dto.partId } });
      if (!part) throw new NotFoundException(`Part ${dto.partId} not found`);
      (passage as any).part = part;
    }
    if (dto.typeId !== undefined) {
      const type = await this.passageTypeRepo.findOne({
        where: { id: dto.typeId },
      });
      if (!type)
        throw new NotFoundException(`PassageType ${dto.typeId} not found`);
      (passage as any).type = type;
    }

    Object.assign(passage, {
      content: dto.content !== undefined ? dto.content : passage.content,
      audioUrl: dto.audioUrl !== undefined ? dto.audioUrl : passage.audioUrl,
      transcript:
        dto.transcript !== undefined ? dto.transcript : passage.transcript,
      imageUrl: dto.imageUrl !== undefined ? dto.imageUrl : passage.imageUrl,
    });

    return this.passageRepo.save(passage);
  }

  async remove(id: string) {
    await this.findOne(id); // ném 404 nếu không có

    // Xóa mềm các câu hỏi liên quan trước khi xóa passage
    const questions = await this.questionRepo.find({
      where: { passage: { id } },
    });
    if (questions.length > 0) {
      await this.questionRepo.softDelete(questions.map((q) => q.id));
    }

    await this.passageRepo.softDelete(id);
    return { message: 'Passage deleted successfully', id };
  }

  async review(id: string, dto: ReviewQuestionDto, reviewerId: string) {
    await this.findOne(id); // ném 404 nếu không có

    const questions = await this.questionRepo.find({
      where: { passage: { id } },
    });
    if (questions.length === 0) {
      throw new BadRequestException('Passage không có câu hỏi nào để duyệt');
    }

    for (const q of questions) {
      q.reviewStatus = dto.status;
      q.reviewedBy = reviewerId;
      // You can process dto.reason here if there's a column for it
    }

    await this.questionRepo.save(questions);

    return {
      message: `Đã ${dto.status === 'approved' ? 'duyệt' : 'từ chối'} passage và ${questions.length} câu hỏi thành công`,
      passageId: id,
      updatedQuestions: questions.length,
    };
  }
}
