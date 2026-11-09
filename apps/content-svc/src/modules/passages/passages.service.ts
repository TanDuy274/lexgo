import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Passage } from '../questions/entities/passage.entity';
import { Question } from '../questions/entities/question.entity';

/**
 * Đọc một nhóm câu (đoạn văn / bài nghe) kèm các câu của nhóm cho trình soạn đề.
 * Tạo / sửa / duyệt nhóm đi qua module questions (lưu cả nhóm một lượt), không có route riêng ở đây.
 */
@Injectable()
export class PassagesService {
  constructor(
    @InjectRepository(Passage)
    private readonly passageRepo: Repository<Passage>,
    @InjectRepository(Question)
    private readonly questionRepo: Repository<Question>,
  ) {}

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
}
