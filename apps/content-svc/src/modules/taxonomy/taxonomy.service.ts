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
import { MISSING_LABELS_SQL } from '../questions/questions.service';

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

  /**
   * Mỗi nhãn đang dùng cho bao nhiêu câu / đoạn (trang Phân loại của admin). Chỉ đếm câu chưa xóa.
   * `missingLabels` cùng quy tắc với Ngân hàng (MISSING_LABELS_SQL) để hai trang ra cùng số.
   */
  async usage() {
    const q = <T>(sql: string): Promise<T[]> =>
      this.partRepo.manager.query(sql);
    const [parts, grammar, formats, passageTypes] = await Promise.all([
      q<{
        part_id: number;
        exam: number;
        practice: number;
        missing_labels: number;
        missing_format: number;
      }>(
        `SELECT part.id AS part_id,
           count(q.id) FILTER (WHERE q.pool = 'exam')::int AS exam,
           count(q.id) FILTER (WHERE q.pool = 'practice')::int AS practice,
           count(q.id) FILTER (WHERE ${MISSING_LABELS_SQL})::int AS missing_labels,
           count(q.id) FILTER (WHERE NOT EXISTS (
             SELECT 1 FROM content_svc.question_question_formats f WHERE f.question_id = q.id))::int AS missing_format
         FROM content_svc.parts part
         LEFT JOIN content_svc.questions q ON q.part_id = part.id AND q.deleted_at IS NULL
         GROUP BY part.id`,
      ),
      q<{ topic_id: number; questions: number }>(
        `SELECT g.topic_id, count(*)::int AS questions
         FROM content_svc.question_grammar_topics g
         JOIN content_svc.questions q ON q.id = g.question_id AND q.deleted_at IS NULL
         GROUP BY g.topic_id`,
      ),
      q<{ format_id: number; part_code: string; questions: number }>(
        `SELECT f.format_id, part.code AS part_code, count(*)::int AS questions
         FROM content_svc.question_question_formats f
         JOIN content_svc.questions q ON q.id = f.question_id AND q.deleted_at IS NULL
         JOIN content_svc.parts part ON part.id = q.part_id
         GROUP BY f.format_id, part.code`,
      ),
      q<{ type_id: number; passages: number }>(
        `SELECT type_id, count(*)::int AS passages
         FROM content_svc.passages
         WHERE deleted_at IS NULL AND type_id IS NOT NULL
         GROUP BY type_id`,
      ),
    ]);
    const byFormat = new Map<
      number,
      { questions: number; byPart: Record<string, number> }
    >();
    for (const r of formats) {
      const f = byFormat.get(r.format_id) ?? { questions: 0, byPart: {} };
      f.questions += r.questions;
      f.byPart[r.part_code] = r.questions;
      byFormat.set(r.format_id, f);
    }
    return {
      parts: parts.map((r) => ({
        partId: r.part_id,
        exam: r.exam,
        practice: r.practice,
        missingLabels: r.missing_labels,
        missingFormat: r.missing_format,
      })),
      grammarTopics: grammar.map((r) => ({
        topicId: r.topic_id,
        questions: r.questions,
      })),
      formats: [...byFormat].map(([formatId, f]) => ({ formatId, ...f })),
      passageTypes: passageTypes.map((r) => ({
        typeId: r.type_id,
        passages: r.passages,
      })),
    };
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
