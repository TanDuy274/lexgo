import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { practicePoolSql } from '../tests/question-pool';

/** Dữ liệu chấm một câu (POST /internal/grading). */
export type GradingQuestion = {
  part: number | null;
  skill: 'listening' | 'reading' | null;
  pool: 'exam' | 'practice';
  difficulty: string | null;
  grammarTopicIds: number[];
  /** Chủ đề từ vựng đầu tiên (giữ cho event attempt.submitted) */
  vocabTopicId: number | null;
  vocabTopicIds: number[];
  /** Dạng câu (question_formats: chi tiết, suy luận…), cho năng lực theo dạng câu của Listening */
  formatIds: number[];
  /** Phiên bản câu hỏi đang dùng để chấm (null với câu nạp thẳng từ đề mẫu, chưa có revision) */
  revisionId: string | null;
  /** Nhãn đáp án đúng theo phiên bản đang dùng (null: câu chưa có đáp án → không chấm) */
  correctLabel: string | null;
  /** id lựa chọn → nhãn (A–D), để chấm theo nhãn của phiên bản */
  choiceLabels: Record<string, string>;
};

export type GradingData = {
  test: {
    id: string;
    examId: number | null;
    /** Số câu của đề theo Part (cả câu học viên bỏ trống) */
    partCounts: { part: number; skill: string; n: number }[];
  } | null;
  questions: Record<string, GradingQuestion>;
};

const PART_NUMBER = `(regexp_match(p.code, '\\d+'))[1]::int`;

/**
 * Dữ liệu câu hỏi cho service khác qua API nội bộ, thay cho việc đọc thẳng schema content_svc:
 * chấm bài (practice-svc), kho của câu và số câu kho luyện (analytics-svc).
 * Hợp đồng: docs/api-contracts/content-internal.md.
 */
@Injectable()
export class QuestionFactsService {
  constructor(private readonly dataSource: DataSource) {}

  async grading(questionIds: string[], testId?: string): Promise<GradingData> {
    const ids = [...new Set(questionIds)];
    const questions: Record<string, GradingQuestion> = {};
    if (ids.length) {
      // Không lọc câu đã xóa: lượt làm bài cũ vẫn phải chấm / tính lại được
      const rows: {
        id: string;
        part: number | null;
        skill: string | null;
        pool: 'exam' | 'practice';
        difficulty: string | null;
        grammar_topic_ids: number[];
        vocab_topic_ids: number[];
        format_ids: number[];
        revision_id: string | null;
        choices_snapshot: { label?: string; isCorrect?: boolean }[] | null;
      }[] = await this.dataSource.query(
        `SELECT q.id, ${PART_NUMBER} AS part, p.skill, q.pool, q.difficulty,
                COALESCE((SELECT array_agg(DISTINCT g.topic_id ORDER BY g.topic_id)
                            FROM content_svc.question_grammar_topics g WHERE g.question_id = q.id), '{}') AS grammar_topic_ids,
                COALESCE((SELECT array_agg(DISTINCT v.topic_id ORDER BY v.topic_id)
                            FROM content_svc.question_vocab_topics v WHERE v.question_id = q.id), '{}') AS vocab_topic_ids,
                COALESCE((SELECT array_agg(DISTINCT f.format_id ORDER BY f.format_id)
                            FROM content_svc.question_question_formats f WHERE f.question_id = q.id), '{}') AS format_ids,
                qr.id AS revision_id, qr.choices_snapshot
           FROM content_svc.questions q
           JOIN content_svc.parts p ON p.id = q.part_id
           LEFT JOIN content_svc.question_revisions qr
             ON qr.question_id = q.id AND qr.version_no = q.current_version_no
          WHERE q.id = ANY($1)`,
        [ids],
      );
      const choices: {
        id: string;
        question_id: string;
        label: string;
        is_correct: boolean;
      }[] = await this.dataSource.query(
        `SELECT id, question_id, label, is_correct FROM content_svc.choices WHERE question_id = ANY($1)`,
        [ids],
      );
      for (const r of rows) {
        const own = choices.filter((c) => c.question_id === r.id);
        // FR-15: chấm theo phiên bản câu hỏi hiện hành (snapshot lúc duyệt), câu chưa có revision thì theo bảng sống
        const snapshotCorrect = r.choices_snapshot?.find(
          (c) => c.isCorrect,
        )?.label;
        questions[r.id] = {
          part: r.part,
          skill:
            r.skill === 'listening' || r.skill === 'reading' ? r.skill : null,
          pool: r.pool,
          difficulty: r.difficulty,
          grammarTopicIds: r.grammar_topic_ids ?? [],
          vocabTopicId: r.vocab_topic_ids?.[0] ?? null,
          vocabTopicIds: r.vocab_topic_ids ?? [],
          formatIds: r.format_ids ?? [],
          revisionId: r.revision_id,
          correctLabel:
            snapshotCorrect ?? own.find((c) => c.is_correct)?.label ?? null,
          choiceLabels: Object.fromEntries(own.map((c) => [c.id, c.label])),
        };
      }
    }

    let test: GradingData['test'] = null;
    if (testId) {
      const [t]: { exam_id: number | null }[] = await this.dataSource.query(
        `SELECT exam_id FROM content_svc.tests WHERE id = $1`,
        [testId],
      );
      if (t) {
        const partCounts: { part: number; skill: string; n: number }[] =
          await this.dataSource.query(
            `SELECT ${PART_NUMBER} AS part, p.skill, COUNT(*)::int AS n
               FROM content_svc.test_questions tq
               JOIN content_svc.questions q ON q.id = tq.question_id
               JOIN content_svc.parts p ON p.id = q.part_id
              WHERE tq.test_id = $1
              GROUP BY p.code, p.skill
              ORDER BY 1`,
            [testId],
          );
        test = { id: testId, examId: t.exam_id, partCounts };
      }
    }
    return { test, questions };
  }

  /** Câu nào trong `ids` thuộc kho đề đo (analytics-svc: chỉ tính lần đầu gặp câu đề đo) */
  async examPoolIds(ids: string[]): Promise<{ exam: string[] }> {
    if (!ids.length) return { exam: [] };
    const rows: { id: string }[] = await this.dataSource.query(
      `SELECT id FROM content_svc.questions WHERE id = ANY($1) AND pool = 'exam'`,
      [[...new Set(ids)]],
    );
    return { exam: rows.map((r) => r.id) };
  }

  /**
   * Số câu có sẵn trong kho luyện theo Part và theo chủ đề ngữ pháp (analytics-svc không gợi ý luyện
   * chủ đề thiếu câu). Chủ đề ngữ pháp chỉ đếm câu lẻ: bài luyện chủ đề không lấy câu trong đoạn văn.
   */
  async practicePoolCounts() {
    const byPart: { part: number; n: number }[] = await this.dataSource.query(
      `SELECT ${PART_NUMBER} AS part, COUNT(*)::int AS n
         FROM content_svc.questions q JOIN content_svc.parts p ON p.id = q.part_id
        WHERE ${practicePoolSql('q')}
        GROUP BY p.code ORDER BY 1`,
    );
    const byTopic: { topic_id: number; n: number }[] =
      await this.dataSource.query(
        `SELECT g.topic_id, COUNT(DISTINCT q.id)::int AS n
           FROM content_svc.questions q
           JOIN content_svc.question_grammar_topics g ON g.question_id = q.id
          WHERE q.passage_id IS NULL AND ${practicePoolSql('q')}
          GROUP BY g.topic_id ORDER BY 1`,
      );
    // Listening theo dạng câu (Part 1–4): số câu đúng dạng trong kho luyện (Part 3/4: bài luyện lấy trọn nhóm của các câu này)
    const byFormat: { format_id: number; n: number }[] =
      await this.dataSource.query(
        `SELECT f.format_id, COUNT(DISTINCT q.id)::int AS n
           FROM content_svc.questions q
           JOIN content_svc.parts p ON p.id = q.part_id
           JOIN content_svc.question_question_formats f ON f.question_id = q.id
          WHERE p.code IN ('P1', 'P2', 'P3', 'P4') AND ${practicePoolSql('q')}
          GROUP BY f.format_id ORDER BY 1`,
      );
    return {
      byPart: Object.fromEntries(byPart.map((r) => [r.part, r.n])),
      byGrammarTopic: Object.fromEntries(byTopic.map((r) => [r.topic_id, r.n])),
      byListeningFormat: Object.fromEntries(
        byFormat.map((r) => [r.format_id, r.n]),
      ),
    };
  }
}
