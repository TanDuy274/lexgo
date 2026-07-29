import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Passage } from '../questions/entities/passage.entity';
import { Part } from '../taxonomy/entities/part.entity';
import { PassageType } from '../taxonomy/entities/passage-type.entity';
import { Question } from '../questions/entities/question.entity';
import { CreatePassageDto } from './dto/create-passage.dto';
import { UpdatePassageDto } from './dto/update-passage.dto';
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

    const type = await this.passageTypeRepo.findOne({ where: { id: dto.typeId } });
    if (!type) throw new NotFoundException(`PassageType ${dto.typeId} not found`);

    const passage = this.passageRepo.create({
      part,
      type,
      content: dto.content,
      audioUrl: dto.audioUrl,
      transcript: dto.transcript,
      imageUrl: dto.imageUrl,
    });
    return this.passageRepo.save(passage);
  }

  async findAll(partId?: number, typeId?: number, pagination?: PaginationDto) {
    const page  = pagination?.page  ?? 1;
    const limit = pagination?.limit ?? 20;

    const qb = this.passageRepo
      .createQueryBuilder('passage')
      .leftJoinAndSelect('passage.part', 'part')
      .leftJoinAndSelect('passage.type', 'type');

    if (partId) qb.andWhere('part.id = :partId', { partId });
    if (typeId) qb.andWhere('type.id = :typeId', { typeId });

    qb.orderBy('passage.id', 'DESC').skip((page - 1) * limit).take(limit);

    const [data, total] = await qb.getManyAndCount();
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
      relations: { questionType: true, part: true },
      order: { createdAt: 'ASC' },
    });

    return { ...passage, questions };
  }

  async update(id: string, dto: UpdatePassageDto) {
    const passage = await this.findOne(id);

    if (dto.partId !== undefined) {
      const part = await this.partRepo.findOne({ where: { id: dto.partId } });
      if (!part) throw new NotFoundException(`Part ${dto.partId} not found`);
      (passage as any).part = part;
    }
    if (dto.typeId !== undefined) {
      const type = await this.passageTypeRepo.findOne({ where: { id: dto.typeId } });
      if (!type) throw new NotFoundException(`PassageType ${dto.typeId} not found`);
      (passage as any).type = type;
    }

    Object.assign(passage, {
      content:    dto.content    !== undefined ? dto.content : passage.content,
      audioUrl:   dto.audioUrl   !== undefined ? dto.audioUrl : passage.audioUrl,
      transcript: dto.transcript !== undefined ? dto.transcript : passage.transcript,
      imageUrl:   dto.imageUrl   !== undefined ? dto.imageUrl : passage.imageUrl,
    });

    return this.passageRepo.save(passage);
  }

  async remove(id: string) {
    const passage = await this.findOne(id);

    // Kiểm tra không còn câu hỏi nào reference
    const questionCount = await this.questionRepo.count({
      where: { passage: { id } },
    });
    if (questionCount > 0) {
      throw new BadRequestException(
        `Cannot delete passage: ${questionCount} question(s) still reference this passage.`,
      );
    }

    await this.passageRepo.softDelete(id);
    return { message: 'Passage deleted successfully', id };
  }
}
