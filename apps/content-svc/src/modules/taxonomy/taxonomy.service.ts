import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Exam } from './entities/exam.entity';
import { Part } from './entities/part.entity';
import { QuestionType } from './entities/question-type.entity';
import { QuestionFormat } from './entities/question-format.entity';
import { PassageType } from './entities/passage-type.entity';
import { GrammarTopic } from './entities/grammar-topic.entity';
import { VocabTopic } from './entities/vocab-topic.entity';

@Injectable()
export class TaxonomyService {
  constructor(
    @InjectRepository(Exam)
    private readonly examRepo: Repository<Exam>,
    @InjectRepository(Part)
    private readonly partRepo: Repository<Part>,
    @InjectRepository(QuestionType)
    private readonly questionTypeRepo: Repository<QuestionType>,
    @InjectRepository(QuestionFormat)
    private readonly questionFormatRepo: Repository<QuestionFormat>,
    @InjectRepository(PassageType)
    private readonly passageTypeRepo: Repository<PassageType>,
    @InjectRepository(GrammarTopic)
    private readonly grammarTopicRepo: Repository<GrammarTopic>,
    @InjectRepository(VocabTopic)
    private readonly vocabTopicRepo: Repository<VocabTopic>,
  ) {}

  findAllExams() {
    return this.examRepo.find({ order: { id: 'ASC' } });
  }

  findAllParts(examId?: number) {
    return this.partRepo.find({
      where: examId ? { exam: { id: examId } } : {},
      relations: { exam: true },
      order: { id: 'ASC' },
    });
  }

  findAllQuestionTypes() {
    return this.questionTypeRepo.find({ order: { id: 'ASC' } });
  }

  /** Kèm Part (dạng câu riêng của 1 Part, vd. Part 1/2; null: dùng chung nhiều Part) */
  findAllQuestionFormats() {
    return this.questionFormatRepo.find({
      relations: { part: true },
      order: { id: 'ASC' },
    });
  }

  findAllPassageTypes() {
    return this.passageTypeRepo.find({ order: { id: 'ASC' } });
  }

  findAllGrammarTopics() {
    return this.grammarTopicRepo.find({
      relations: { parent: true },
      order: { id: 'ASC' },
    });
  }

  findAllVocabTopics() {
    return this.vocabTopicRepo.find({ order: { id: 'ASC' } });
  }

  async createVocabTopic(data: {
    code: string;
    name: string;
    language?: string;
  }) {
    await this.assertVocabTopicCodeFree(data.code);
    const topic = this.vocabTopicRepo.create({
      code: data.code,
      name: data.name,
      language: data.language || 'en',
    });
    return this.vocabTopicRepo.save(topic);
  }

  async updateVocabTopic(
    id: number,
    data: { code?: string; name?: string; language?: string },
  ) {
    const topic = await this.vocabTopicRepo.findOne({ where: { id } });
    if (!topic) throw new NotFoundException('Không tìm thấy chủ đề');
    if (data.code && data.code !== topic.code)
      await this.assertVocabTopicCodeFree(data.code);
    if (data.code) topic.code = data.code;
    if (data.name) topic.name = data.name;
    if (data.language) topic.language = data.language;
    return this.vocabTopicRepo.save(topic);
  }

  /** Không xóa chủ đề còn từ vựng (kể cả từ đã xóa mềm: khóa ngoại vẫn trỏ tới). */
  async deleteVocabTopic(id: number) {
    const topic = await this.vocabTopicRepo.findOne({ where: { id } });
    if (!topic) throw new NotFoundException('Không tìm thấy chủ đề');
    const [{ n }] = await this.vocabTopicRepo.manager.query(
      `SELECT COUNT(*)::int AS n FROM content_svc.vocabulary WHERE topic_id = $1`,
      [id],
    );
    if (n > 0) {
      throw new ConflictException(
        `Chủ đề "${topic.name}" đang có ${n} từ vựng. Chuyển các từ sang chủ đề khác trước khi xóa.`,
      );
    }
    return this.vocabTopicRepo.remove(topic);
  }

  private async assertVocabTopicCodeFree(code: string) {
    if (await this.vocabTopicRepo.exists({ where: { code } })) {
      throw new ConflictException(`Mã chủ đề "${code}" đã tồn tại`);
    }
  }
}
