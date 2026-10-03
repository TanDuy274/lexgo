import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  ApplyTranslationsDto,
  ApplyTranscriptsDto,
} from './dto/apply-translations.dto';

// Lời câu hỏi cần dịch: Part 1 và Part 6 không có lời câu hỏi (content rỗng)
const NEEDS_QUESTION_TR = `COALESCE(q.content, '') <> '' AND COALESCE(q.translation, '') = ''`;
const NEEDS_CHOICE_TR = `EXISTS (SELECT 1 FROM content_svc.choices c
  WHERE c.question_id = q.id AND COALESCE(c.translation, '') = '' AND COALESCE(c.content, '') <> '')`;

/**
 * Bổ sung phần chữ còn thiếu của ngân hàng câu hỏi, chỉ điền chỗ đang trống (không ghi đè người soạn):
 * - bản dịch lời câu hỏi, phương án, đoạn văn (ai-svc `scripts/fill_translations.py`);
 * - transcript tiếng Anh của bài nghe Part 3/4 nhập từ nguồn chỉ có audio (ai-svc
 *   `scripts/fill_transcripts.py` nghe audio rồi chép lại).
 */
@Injectable()
export class QuestionTranslationsService {
  constructor(private readonly dataSource: DataSource) {}

  async findMissing(opts: { limit?: number; pool?: string }) {
    const limit = Math.min(opts.limit ?? 2000, 2000);
    const poolCond = opts.pool ? `AND q.pool::text = $2` : '';
    const params: unknown[] = [limit, ...(opts.pool ? [opts.pool] : [])];

    const questions: unknown[] = await this.dataSource.query(
      `SELECT q.id, p.code AS "partCode",
              CASE WHEN ${NEEDS_QUESTION_TR} THEN q.content END AS content,
              COALESCE((SELECT json_agg(json_build_object('id', c.id, 'label', c.label, 'content', c.content)
                                 ORDER BY c.label)
                          FROM content_svc.choices c
                         WHERE c.question_id = q.id AND COALESCE(c.translation, '') = ''
                           AND COALESCE(c.content, '') <> ''), '[]'::json) AS choices
       FROM content_svc.questions q
       JOIN content_svc.parts p ON p.id = q.part_id
       WHERE q.deleted_at IS NULL AND ((${NEEDS_QUESTION_TR}) OR ${NEEDS_CHOICE_TR}) ${poolCond}
       ORDER BY p.code, q.code NULLS LAST, q.group_order
       LIMIT $1`,
      params,
    );

    const passages: unknown[] = await this.dataSource.query(
      `SELECT ps.id, p.code AS "partCode",
              COALESCE(NULLIF(ps.transcript, ''), ps.content) AS text
       FROM content_svc.passages ps
       JOIN content_svc.parts p ON p.id = ps.part_id
       WHERE ps.deleted_at IS NULL AND COALESCE(ps.translation, '') = ''
         AND COALESCE(NULLIF(ps.transcript, ''), ps.content, '') <> ''
         ${opts.pool ? `AND EXISTS (SELECT 1 FROM content_svc.questions q WHERE q.passage_id = ps.id AND q.pool::text = $2)` : ''}
       ORDER BY p.code, ps.code
       LIMIT $1`,
      params,
    );
    return { questions, passages };
  }

  /** Bài nghe Part 3/4 có audio nhưng chưa có transcript, kèm câu hỏi và bản dịch (để đối chiếu) */
  async findMissingTranscripts(limit = 200) {
    const rows: unknown[] = await this.dataSource.query(
      `SELECT ps.id, p.code AS "partCode", ps.audio_url AS "audioUrl", ps.translation,
              (SELECT json_agg(q.content ORDER BY q.group_order) FROM content_svc.questions q
                WHERE q.passage_id = ps.id AND q.deleted_at IS NULL) AS questions
       FROM content_svc.passages ps
       JOIN content_svc.parts p ON p.id = ps.part_id
       WHERE ps.deleted_at IS NULL AND p.code IN ('P3', 'P4')
         AND ps.audio_url IS NOT NULL AND COALESCE(ps.transcript, '') = ''
       ORDER BY p.code, ps.code
       LIMIT $1`,
      [Math.min(limit, 500)],
    );
    return rows;
  }

  /** Ghi transcript (và content, như lúc seed) + số người nói; chỉ khi đang trống */
  async applyTranscripts(dto: ApplyTranscriptsDto) {
    let passages = 0;
    for (const t of dto.passages ?? []) {
      const transcript = t.transcript?.trim();
      if (!transcript) continue;
      const speakers = new Set(
        transcript
          .split('\n')
          .map((l) => l.match(/^([WM]\d?)\s*:/)?.[1])
          .filter(Boolean),
      ).size;
      const r: [unknown[], number] = await this.dataSource.query(
        `UPDATE content_svc.passages
         SET transcript = $2, content = $2, speaker_count = COALESCE($3, speaker_count)
         WHERE id = $1 AND COALESCE(transcript, '') = ''`,
        [t.id, transcript, speakers || 1],
      );
      passages += r[1];
    }
    return { passages };
  }

  async apply(dto: ApplyTranslationsDto) {
    let questions = 0;
    let choices = 0;
    let passages = 0;
    await this.dataSource.transaction(async (em) => {
      for (const q of dto.questions ?? []) {
        if (q.translation?.trim()) {
          const r: [unknown[], number] = await em.query(
            `UPDATE content_svc.questions SET translation = $2
             WHERE id = $1 AND COALESCE(translation, '') = ''`,
            [q.id, q.translation.trim()],
          );
          questions += r[1];
        }
        for (const c of q.choices ?? []) {
          if (!c.translation?.trim()) continue;
          const r: [unknown[], number] = await em.query(
            `UPDATE content_svc.choices SET translation = $3
             WHERE id = $1 AND question_id = $2 AND COALESCE(translation, '') = ''`,
            [c.id, q.id, c.translation.trim()],
          );
          choices += r[1];
        }
      }
      for (const p of dto.passages ?? []) {
        if (!p.translation?.trim()) continue;
        // Part 6/7: văn bản tách trong documents[]; bản dịch chung gán cho văn bản đầu (như lúc seed)
        const r: [unknown[], number] = await em.query(
          `UPDATE content_svc.passages SET translation = $2,
             documents = CASE
               WHEN jsonb_typeof(documents) = 'array' AND jsonb_array_length(documents) > 0
                    AND COALESCE(documents->0->>'translation', '') = ''
               THEN jsonb_set(documents, '{0,translation}', to_jsonb($2::text))
               ELSE documents END
           WHERE id = $1 AND COALESCE(translation, '') = ''`,
          [p.id, p.translation.trim()],
        );
        passages += r[1];
      }
    });
    return { questions, choices, passages };
  }
}
