import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DictationTrack } from './entities/dictation-track.entity';
import type { DictationResult } from './entities/dictation-progress.entity';
import { UpsertDictationTrackDto } from './dto/upsert-dictation-track.dto';
import { RecordDictationProgressDto } from './dto/record-dictation-progress.dto';
import { measurementTestSql } from '../tests/question-pool';
import { internalSecret } from '../../common/internal-call';

// Đề hiện cho học viên: đã xuất bản, không phải đề sinh riêng cho một người, và KHÔNG phải đề đo
// (Full test / Mini mixed, question-pool.ts): nghe chép hiện nguyên transcript nên chỉ dùng đề luyện,
// nếu không học viên đọc trước lời của đề đo.
const VISIBLE_TEST = `t.status = 'published' AND t.deleted_at IS NULL AND t.is_ai_generated = false
  AND NOT ${measurementTestSql('t')}`;
// Bài nghe chép của từng đề × Part (một track có thể thuộc nhiều đề)
const TRACK_LINKS = `
  SELECT DISTINCT tq.test_id, q.part_id, dt.id AS track_id, jsonb_array_length(dt.segments) AS n
  FROM content_svc.test_questions tq
  JOIN content_svc.questions q ON q.id = tq.question_id AND q.deleted_at IS NULL
    AND q.pool = 'practice'
  JOIN content_svc.dictation_tracks dt ON dt.question_id = q.id OR dt.passage_id = q.passage_id
  WHERE q.part_id BETWEEN 1 AND 4`;
// Thứ tự hàng trong danh sách: đề đầy đủ → đề rút gọn → bài luyện Part
const TYPE_ORDER: Record<string, number> = {
  full_test: 0,
  mini_test: 1,
  part_practice: 2,
};

@Injectable()
export class DictationService {
  private readonly logger = new Logger(DictationService.name);

  constructor(
    @InjectRepository(DictationTrack)
    private readonly trackRepo: Repository<DictationTrack>,
  ) {}

  // ──────────────────────────────────────────────
  // HỌC VIÊN
  // ──────────────────────────────────────────────

  /**
   * Danh sách đề × Part 1–4 có bài nghe chép: số bài (câu lẻ / đoạn) và số câu nghe. Có `userId` thì
   * kèm tiến độ: số câu đã làm, số câu tự điền đúng, lần luyện gần nhất. Bài dùng chung giữa nhiều đề
   * (vd Mini dùng lại câu của đề đầy đủ) thì tiến độ cũng dùng chung.
   */
  async catalog(userId?: string) {
    const rows: {
      id: string;
      title: string;
      type: string;
      createdAt: Date;
      partId: number;
      tracks: number;
      sentences: number;
      done: number;
      correct: number;
      lastAt: Date | null;
    }[] = await this.trackRepo.manager.query(
      `WITH links AS (${TRACK_LINKS}),
       mine AS (
         SELECT track_id, count(*)::int AS done,
                count(*) FILTER (WHERE result = 'correct')::int AS correct,
                max(updated_at) AS last_at
         FROM content_svc.dictation_progress WHERE user_id = $1
         GROUP BY track_id
       )
       SELECT t.id, t.title, t.type, t.created_at AS "createdAt", l.part_id AS "partId",
              count(*)::int AS tracks, sum(l.n)::int AS sentences,
              coalesce(sum(m.done), 0)::int AS done, coalesce(sum(m.correct), 0)::int AS correct,
              max(m.last_at) AS "lastAt"
       FROM links l
       JOIN content_svc.tests t ON t.id = l.test_id
       LEFT JOIN mine m ON m.track_id = l.track_id
       WHERE ${VISIBLE_TEST}
       GROUP BY t.id, l.part_id
       ORDER BY t.created_at, l.part_id`,
      [userId ?? null],
    );

    type Part = {
      partId: number;
      tracks: number;
      sentences: number;
      progress: { done: number; correct: number; lastAt: Date | null } | null;
    };
    const tests = new Map<
      string,
      {
        id: string;
        title: string;
        type: string;
        createdAt: Date;
        parts: Part[];
      }
    >();
    for (const r of rows) {
      const t = tests.get(r.id) ?? {
        id: r.id,
        title: r.title,
        type: r.type,
        createdAt: r.createdAt,
        parts: [],
      };
      t.parts.push({
        partId: r.partId,
        tracks: r.tracks,
        sentences: r.sentences,
        progress: userId
          ? { done: r.done, correct: r.correct, lastAt: r.lastAt }
          : null,
      });
      tests.set(r.id, t);
    }
    return [...tests.values()].sort(
      (a, b) =>
        (TYPE_ORDER[a.type] ?? 9) - (TYPE_ORDER[b.type] ?? 9) ||
        a.title.localeCompare(b.title, 'vi', { numeric: true }),
    );
  }

  /**
   * Các bài nghe chép của một Part trong đề, theo thứ tự câu trong đề. Có `userId` thì mỗi bài kèm
   * `progress`: { thứ tự câu: kết quả } của học viên.
   */
  async session(testId: string, partId: number, userId?: string) {
    this._assertPart(partId);
    const [test]: { id: string; title: string }[] =
      await this.trackRepo.manager.query(
        `SELECT t.id, t.title FROM content_svc.tests t WHERE t.id = $1 AND ${VISIBLE_TEST}`,
        [testId],
      );
    if (!test) throw new NotFoundException(`Test ${testId} not found`);

    const items: {
      id: string;
      audioUrl: string;
      duration: number;
      segments: DictationTrack['segments'];
      peaks: number[];
      orderNos: number[];
      imageUrl: string | null;
      imageCredit: Record<string, string> | null;
      progress: Record<string, DictationResult>;
    }[] = await this.trackRepo.manager.query(
      `SELECT dt.id, dt.audio_url AS "audioUrl", dt.duration, dt.segments, dt.peaks,
              array_agg(tq.order_no ORDER BY tq.order_no) AS "orderNos",
              coalesce(max(q.image_url), max(p.image_url)) AS "imageUrl",
              -- Ghi công ảnh kho ảnh (Unsplash) phải hiện cùng ảnh
              (array_agg(q.image_credit) FILTER (WHERE q.image_credit IS NOT NULL))[1] AS "imageCredit",
              coalesce((SELECT jsonb_object_agg(dp.segment_index, dp.result)
                          FROM content_svc.dictation_progress dp
                         WHERE dp.track_id = dt.id AND dp.user_id = $3), '{}'::jsonb) AS progress
       FROM content_svc.test_questions tq
       JOIN content_svc.questions q ON q.id = tq.question_id AND q.deleted_at IS NULL
         AND q.pool = 'practice'
       LEFT JOIN content_svc.passages p ON p.id = q.passage_id
       JOIN content_svc.dictation_tracks dt
         ON dt.question_id = q.id OR dt.passage_id = q.passage_id
       WHERE tq.test_id = $1 AND q.part_id = $2
       GROUP BY dt.id
       ORDER BY min(tq.order_no)`,
      [testId, partId, userId ?? null],
    );
    return { test, partId, items };
  }

  /** Ghi kết quả một câu; đã có thì chỉ nâng lên kết quả tốt hơn (xem đáp án rồi tự điền đúng thì tính đúng) */
  async recordProgress(userId: string, dto: RecordDictationProgressDto) {
    const track = await this.trackRepo.findOne({
      where: { id: dto.trackId },
      select: { id: true, segments: true },
    });
    if (!track) throw new NotFoundException(`Track ${dto.trackId} not found`);
    if (dto.segmentIndex >= track.segments.length) {
      throw new BadRequestException('Câu không có trong bài nghe chép');
    }
    const rank = (col: string) =>
      `CASE ${col} WHEN 'correct' THEN 3 WHEN 'checked' THEN 2 ELSE 1 END`;
    const [row]: { result: DictationResult }[] =
      await this.trackRepo.manager.query(
        `INSERT INTO content_svc.dictation_progress (user_id, track_id, segment_index, result)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, track_id, segment_index) DO UPDATE SET
           result = CASE WHEN ${rank('EXCLUDED.result')} > ${rank('dictation_progress.result')}
                         THEN EXCLUDED.result ELSE dictation_progress.result END,
           updated_at = now()
         RETURNING result`,
        [userId, dto.trackId, dto.segmentIndex, dto.result],
      );
    void this.notifyLearningPath(userId, dto.trackId);
    return {
      trackId: dto.trackId,
      segmentIndex: dto.segmentIndex,
      result: row.result,
    };
  }

  /**
   * Số câu đã nghe chép của học viên trong từng đề × Part có chứa bài `trackId` (một bài có thể thuộc nhiều đề).
   * Lộ trình (practice-svc) dùng để đóng task `dictation` khi đạt mốc số câu.
   */
  async progressByTest(userId: string, trackId: string) {
    const rows: {
      testId: string;
      partId: number;
      done: number;
      sentences: number;
    }[] = await this.trackRepo.manager.query(
      `WITH links AS (${TRACK_LINKS}),
         mine AS (
           SELECT track_id, count(*)::int AS done
           FROM content_svc.dictation_progress WHERE user_id = $1 GROUP BY track_id
         )
         SELECT l.test_id AS "testId", l.part_id AS "partId",
                coalesce(sum(m.done), 0)::int AS done, sum(l.n)::int AS sentences
         FROM links l
         JOIN content_svc.tests t ON t.id = l.test_id
         LEFT JOIN mine m ON m.track_id = l.track_id
         WHERE ${VISIBLE_TEST}
           AND (l.test_id, l.part_id) IN (SELECT test_id, part_id FROM links WHERE track_id = $2)
         GROUP BY l.test_id, l.part_id`,
      [userId, trackId],
    );
    return rows;
  }

  /**
   * Báo lộ trình (practice-svc C4b) tiến độ nghe chép sau mỗi câu. Không chờ, không ném lỗi: lộ trình hỏng không
   * được làm hỏng việc lưu tiến độ; lỗi mạng / 5xx thử lại 1 lần sau 5 giây.
   */
  private async notifyLearningPath(
    userId: string,
    trackId: string,
    retriesLeft = 1,
  ) {
    let failure: string;
    try {
      const tests = await this.progressByTest(userId, trackId);
      if (!tests.length) return;
      const res = await fetch(
        `${process.env.PRACTICE_SVC_URL ?? 'http://practice-svc:3003'}/learning-paths/internal/dictation-progress`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-internal-secret': internalSecret(),
          },
          body: JSON.stringify({ userId, tests }),
          signal: AbortSignal.timeout(5000),
        },
      );
      if (res.ok) return;
      failure = `HTTP ${res.status}`;
      if (res.status < 500) retriesLeft = 0;
    } catch (err) {
      failure = String(err);
    }
    if (retriesLeft > 0) {
      setTimeout(
        () => void this.notifyLearningPath(userId, trackId, retriesLeft - 1),
        5000,
      );
    } else {
      this.logger.warn(
        `Không báo được tiến độ nghe chép cho lộ trình (user ${userId}): ${failure}`,
      );
    }
  }

  /** Làm lại từ đầu: xoá tiến độ của học viên với các bài của Part này trong đề */
  async resetProgress(userId: string, testId: string, partId: number) {
    this._assertPart(partId);
    const res: [unknown[], number] = await this.trackRepo.manager.query(
      `DELETE FROM content_svc.dictation_progress dp
       WHERE dp.user_id = $1
         AND dp.track_id IN (SELECT track_id FROM (${TRACK_LINKS}) l
                              WHERE l.test_id = $2 AND l.part_id = $3)`,
      [userId, testId, partId],
    );
    return { deleted: res[1] };
  }

  private _assertPart(partId: number) {
    if (!Number.isInteger(partId) || partId < 1 || partId > 4) {
      throw new BadRequestException('Part nghe chép phải từ 1 đến 4');
    }
  }

  // ──────────────────────────────────────────────
  // NỘI BỘ (script dựng bài nghe chép ở ai-svc)
  // ──────────────────────────────────────────────

  /**
   * Nguồn để dựng bài nghe chép: câu lẻ Part 1/2 và passage Part 3/4 kho luyện có audio, nằm trong
   * ít nhất một đề luyện đã xuất bản (không lấy câu của đề đo). Kèm track hiện có (nếu có) để script bỏ qua bài đã dựng với đúng audio đó.
   */
  async sources() {
    const inPublished = (cond: string) => `EXISTS (
      SELECT 1 FROM content_svc.test_questions tq
      JOIN content_svc.tests t ON t.id = tq.test_id
      JOIN content_svc.questions q2 ON q2.id = tq.question_id
      WHERE ${cond} AND t.status = 'published' AND t.deleted_at IS NULL
        AND NOT ${measurementTestSql('t')})`;

    // Dữ liệu thô chuyển thẳng cho script, không xử lý ở đây
    const questions: unknown[] = await this.trackRepo.manager.query(`
      SELECT q.id, q.part_id AS "partId", q.audio_url AS "audioUrl", q.content, q.translation,
             (SELECT json_agg(json_build_object(
                       'label', c.label, 'content', c.content, 'translation', c.translation)
                     ORDER BY c.label)
                FROM content_svc.choices c WHERE c.question_id = q.id) AS choices,
             CASE WHEN dt.id IS NOT NULL THEN json_build_object(
               'audioUrl', dt.audio_url, 'duration', dt.duration,
               'segments', dt.segments, 'peaks', dt.peaks) END AS track
      FROM content_svc.questions q
      LEFT JOIN content_svc.dictation_tracks dt ON dt.question_id = q.id
      WHERE q.part_id IN (1, 2) AND q.passage_id IS NULL AND q.deleted_at IS NULL
        AND q.pool = 'practice' AND q.audio_url IS NOT NULL
        AND ${inPublished('q2.id = q.id')}
      ORDER BY q.part_id, q.code`);

    const passages: unknown[] = await this.trackRepo.manager.query(`
      SELECT p.id, p.part_id AS "partId", p.audio_url AS "audioUrl", p.transcript, p.translation,
             (SELECT json_agg(q.content ORDER BY q.group_order NULLS LAST, q.code)
                FROM content_svc.questions q
               WHERE q.passage_id = p.id AND q.deleted_at IS NULL) AS questions,
             CASE WHEN dt.id IS NOT NULL THEN json_build_object(
               'audioUrl', dt.audio_url, 'duration', dt.duration,
               'segments', dt.segments, 'peaks', dt.peaks) END AS track
      FROM content_svc.passages p
      LEFT JOIN content_svc.dictation_tracks dt ON dt.passage_id = p.id
      WHERE p.part_id IN (3, 4) AND p.deleted_at IS NULL
        AND p.audio_url IS NOT NULL AND coalesce(p.transcript, '') <> ''
        AND ${inPublished("q2.passage_id = p.id AND q2.deleted_at IS NULL AND q2.pool = 'practice'")}
      ORDER BY p.part_id, p.code`);

    return { questions, passages };
  }

  /** Ghi (tạo hoặc thay) bài nghe chép của một câu lẻ / passage */
  async upsert(dto: UpsertDictationTrackDto) {
    if (!dto.questionId === !dto.passageId) {
      throw new BadRequestException(
        'Cần đúng một trong questionId hoặc passageId',
      );
    }
    const where = dto.questionId
      ? { questionId: dto.questionId }
      : { passageId: dto.passageId };
    const existing = await this.trackRepo.findOne({ where });
    const track = this.trackRepo.merge(existing ?? this.trackRepo.create(), {
      questionId: dto.questionId ?? null,
      passageId: dto.passageId ?? null,
      partId: dto.partId,
      audioUrl: dto.audioUrl,
      duration: dto.duration,
      segments: dto.segments,
      peaks: dto.peaks,
    });
    const saved = await this.trackRepo.save(track);
    return { id: saved.id, segments: saved.segments.length };
  }
}
