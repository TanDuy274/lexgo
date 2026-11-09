import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Inject,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Attempt } from './entities/attempt.entity';
import { AttemptAnswer } from './entities/attempt-answer.entity';
import { SubmitAttemptDto } from './dto/submit-attempt.dto';
import { UscoringService } from '../scoring/scoring.service';
import { LearningPathsService } from '../learning-paths/learning-paths.service';
import {
  ContentSvcError,
  fetchGrading,
  fetchVocabularySummary,
  grammarTopicNames,
  type GradingData,
} from '../../common/clients/content-svc.client';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class UattemptsService {
  private readonly logger = new Logger(UattemptsService.name);

  constructor(
    @InjectRepository(Attempt)
    private readonly attemptRepository: Repository<Attempt>,
    @InjectRepository(AttemptAnswer)
    private readonly attemptAnswerRepository: Repository<AttemptAnswer>,
    private readonly scoringService: UscoringService,
    private readonly learningPathsService: LearningPathsService,
    @Inject('RABBITMQ_SERVICE') private readonly rabbitClient: ClientProxy,
  ) {}

  async submitAttempt(dto: SubmitAttemptDto, userId: string) {
    // 0. Lấy dữ liệu chấm từ content-svc TRƯỚC khi lưu: không lấy được thì báo lỗi mà chưa ghi gì,
    // trang làm đề giữ bài (bản nháp trên máy) để học viên nộp lại
    const questionIds = (dto.answers ?? [])
      .map((a) => a.questionId)
      .filter(Boolean);
    let grading: GradingData;
    try {
      grading = await fetchGrading(dto.examId, questionIds);
    } catch (e) {
      this.logger.error(`Không lấy được dữ liệu chấm: ${(e as Error).message}`);
      if (e instanceof ContentSvcError && e.status >= 400 && e.status < 500)
        throw new BadRequestException(
          'Bài nộp không hợp lệ (đề hoặc câu hỏi không đúng).',
        );
      throw new ServiceUnavailableException(
        'Chưa chấm được bài vì dịch vụ nội dung không phản hồi. Bài làm vẫn được giữ, bạn nộp lại sau ít phút.',
      );
    }

    // 1. Create Attempt record
    const submittedAt = new Date(dto.submittedAt || Date.now());
    // Chưa có luồng theo dõi 'in_progress' riêng, nên ước lượng startedAt từ
    // submittedAt - totalTimeSpent (best-effort, nhưng chính xác hơn nhiều so với việc
    // luôn dùng thời điểm insert thật — cần cho seed back-date của persona sau này).
    const startedAt = dto.totalTimeSpent
      ? new Date(submittedAt.getTime() - dto.totalTimeSpent * 1000)
      : submittedAt;

    const attempt = this.attemptRepository.create({
      userId,
      testId: dto.examId,
      mode: dto.mode,
      scope: dto.scope,
      status: 'submitted',
      startedAt,
      submittedAt,
    });

    const savedAttempt = await this.attemptRepository.save(attempt);

    // 2. Map answers to AttemptAnswer records
    const answersData: AttemptAnswer[] = [];
    if (dto.answers && Array.isArray(dto.answers)) {
      for (const ans of dto.answers) {
        if (!ans.questionId) continue;

        const answer = this.attemptAnswerRepository.create({
          attempt: savedAttempt,
          questionId: ans.questionId,
          selectedChoiceId: ans.selectedChoiceId || undefined,
          answerText: ans.answerText || undefined,
          timeSpentSeconds: ans.timeSpent || 0,
        });
        answersData.push(answer);
      }

      // 3. Save all answers
      if (answersData.length > 0) {
        await this.attemptAnswerRepository.save(answersData);
      }
    }

    this.logger.log(
      `Successfully submitted attempt ${savedAttempt.id} for user ${userId}`,
    );

    // 4. Trigger auto-scoring synchronously
    const scores = await this.scoringService.scoreAttempt(
      savedAttempt.id,
      grading,
    );

    // 5. Update Learning Path if applicable
    try {
      const totalScore = scores?.scaled?.totalScaled || 0;
      await this.learningPathsService.processAttemptSubmitted(
        userId,
        dto.examId,
        totalScore,
      );
    } catch (err) {
      this.logger.error(
        `Failed to update learning path for user ${userId}`,
        err,
      );
    }

    // 6. Emit to RabbitMQ for analytics-svc
    try {
      this.rabbitClient.emit('attempt.submitted', {
        userId,
        attemptId: savedAttempt.id,
        mode: dto.mode,
        scope: dto.scope,
        submittedAt: savedAttempt.submittedAt.toISOString(),
        answers: scores?.detailedAnswers || dto.answers,
        scores: scores?.scaled,
        totalTimeSpent: dto.totalTimeSpent || 0,
      });
      this.logger.log(
        `Emitted attempt.submitted for attempt ${savedAttempt.id}`,
      );
    } catch (err) {
      this.logger.error(
        `Failed to emit attempt.submitted for attempt ${savedAttempt.id}`,
        err,
      );
    }

    // 7. Bài mở từ gợi ý AI Coach → báo ai-svc "đã làm xong" (FR-20); lỗi chỉ log, không ảnh hưởng bài nộp
    if (dto.recommendationId && UUID_RE.test(dto.recommendationId)) {
      this.reportRecommendationCompleted(
        dto.recommendationId,
        userId,
        savedAttempt.id,
      );
    }

    return {
      success: true,
      attemptId: savedAttempt.id,
      scores,
    };
  }

  /** Fire-and-forget như replan C5: lỗi mạng / 5xx thử lại 1 lần sau 5 giây, 4xx (gợi ý không phải của user) thì bỏ. */
  private reportRecommendationCompleted(
    recommendationId: string,
    userId: string,
    attemptId: string,
  ) {
    const url = `${process.env.AI_SVC_URL ?? 'http://ai-svc:8000'}/coach/internal/recommendations/${recommendationId}/completed`;
    const send = async (retriesLeft: number) => {
      let failure: string;
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-internal-secret':
              process.env.INTERNAL_SECRET ?? 'lexgo-internal-secret-2026',
          },
          body: JSON.stringify({ user_id: userId, attempt_id: attemptId }),
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) return;
        failure = `HTTP ${res.status}`;
        if (res.status < 500) retriesLeft = 0;
      } catch (err) {
        failure = `lỗi: ${err}`;
      }
      if (retriesLeft > 0) {
        setTimeout(() => void send(retriesLeft - 1), 5000);
      } else {
        this.logger.warn(
          `Không ghi được gợi ý ${recommendationId} đã làm xong (attempt ${attemptId}): ${failure}`,
        );
      }
    };
    void send(1);
  }

  async getAttemptDetails(attemptId: string, userId: string) {
    const attempt = await this.attemptRepository.findOne({
      where: { id: attemptId, userId },
    });

    if (!attempt) {
      throw new NotFoundException('Attempt not found');
    }

    const scoresResult = await this.attemptRepository.manager.query(
      `SELECT skill, score, max_score FROM practice_svc.attempt_scores WHERE attempt_id = $1`,
      [attemptId],
    );

    const scores = {
      listening:
        Number(scoresResult.find((s: any) => s.skill === 'listening')?.score) ||
        0,
      reading:
        Number(scoresResult.find((s: any) => s.skill === 'reading')?.score) ||
        0,
      total:
        Number(scoresResult.find((s: any) => s.skill === 'total')?.score) || 0,
    };

    const answers = await this.attemptAnswerRepository.find({
      where: { attempt: { id: attemptId } },
    });

    // Detailed Attempt Review — chỉ đọc bảng của practice-svc: Part / chủ đề của câu được lưu kèm
    // lúc chấm (attempt_answers.part_number, grammar_topic_ids — lấy từ content-svc), tên chủ đề
    // lấy qua taxonomy của content-svc.
    // 1. Slow Questions
    const slowQuestionsRes = await this.attemptRepository.manager.query(
      `SELECT ans.question_id, ans.time_spent_seconds, ans.part_number AS part_id
       FROM practice_svc.attempt_answers ans
       WHERE ans.attempt_id = $1
         AND ((ans.part_number IN (1,2,3,4) AND ans.time_spent_seconds > 45) OR
              (ans.part_number IN (5,6) AND ans.time_spent_seconds > 30) OR
              (ans.part_number = 7 AND ans.time_spent_seconds > 60))
       ORDER BY ans.time_spent_seconds DESC`,
      [attemptId],
    );

    // 2. Grammar missed
    const grammarMissedRows: { topic_id: number; missed_count: string }[] =
      await this.attemptRepository.manager.query(
        `SELECT t.topic_id, COUNT(*) AS missed_count
         FROM practice_svc.attempt_answers ans,
              unnest(ans.grammar_topic_ids) AS t(topic_id)
         WHERE ans.attempt_id = $1 AND ans.is_correct = false
         GROUP BY t.topic_id
         ORDER BY missed_count DESC, t.topic_id`,
        [attemptId],
      );
    const topicNames = grammarMissedRows.length
      ? await grammarTopicNames()
      : new Map<number, string>();

    const weakestPartRes = await this.attemptRepository.manager.query(
      `SELECT ans.part_number AS part_id,
              COUNT(ans.id) as total_count,
              SUM(CASE WHEN ans.is_correct THEN 1 ELSE 0 END) as correct_count
       FROM practice_svc.attempt_answers ans
       WHERE ans.attempt_id = $1 AND ans.part_number IS NOT NULL
       GROUP BY ans.part_number
       ORDER BY ans.part_number`,
      [attemptId],
    );

    let weakestPart: any = null;
    let minAccuracy = 101; // Start at 101 so even 100% gets caught if it's the lowest
    weakestPartRes.forEach((row: any) => {
      const total = parseInt(row.total_count || '0');
      const correct = parseInt(row.correct_count || '0');
      if (total > 0) {
        const accuracy = Math.round((correct / total) * 100);
        if (accuracy < minAccuracy) {
          minAccuracy = accuracy;
          weakestPart = {
            partId: row.part_id,
            accuracy,
            total,
            correct,
          };
        }
      }
    });

    return {
      attempt,
      scores,
      answers,
      slowQuestions: slowQuestionsRes,
      grammarMissed: grammarMissedRows.map((row) => ({
        topic: topicNames.get(row.topic_id) ?? `Chủ đề ${row.topic_id}`,
        count: parseInt(row.missed_count, 10),
      })),
      weakestPart,
    };
  }

  async getUserAttempts(userId: string) {
    const attempts = await this.attemptRepository.find({
      where: { userId, status: 'submitted' },
      order: { submittedAt: 'DESC' },
    });

    if (!attempts.length) {
      return [];
    }

    const attemptIds = attempts.map((a) => a.id);

    // Fetch scores for these attempts
    const scoresResult = await this.attemptRepository.manager.query(
      `SELECT attempt_id, skill, score FROM practice_svc.attempt_scores WHERE attempt_id = ANY($1)`,
      [attemptIds],
    );

    // Số câu đúng / đã làm của mọi lượt: bài không đủ Nghe + Đọc không có điểm tổng,
    // web-client hiện "x/y câu" thay vào (lib/attempt-stats.ts)
    const partsAttemptIds = attemptIds;
    const partsStats: Record<string, { correct: number; total: number }> = {};
    if (partsAttemptIds.length > 0) {
      const statsResult = await this.attemptRepository.manager.query(
        `SELECT attempt_id, 
                COUNT(*) as total_answered, 
                SUM(CASE WHEN is_correct = true THEN 1 ELSE 0 END) as correct_count 
         FROM practice_svc.attempt_answers 
         WHERE attempt_id = ANY($1) 
         GROUP BY attempt_id`,
        [partsAttemptIds],
      );
      statsResult.forEach((r: any) => {
        partsStats[r.attempt_id] = {
          correct: parseInt(r.correct_count || '0', 10),
          total: parseInt(r.total_answered || '0', 10),
        };
      });
    }

    return attempts.map((attempt) => {
      const attemptScores = scoresResult.filter(
        (s: any) => s.attempt_id === attempt.id,
      );
      return {
        ...attempt,
        scores: {
          listening:
            Number(
              attemptScores.find((s: any) => s.skill === 'listening')?.score,
            ) || 0,
          reading:
            Number(
              attemptScores.find((s: any) => s.skill === 'reading')?.score,
            ) || 0,
          total:
            Number(
              attemptScores.find((s: any) => s.skill === 'total')?.score,
            ) || 0,
          partsCorrect: partsStats[attempt.id]?.correct || 0,
          partsTotal: partsStats[attempt.id]?.total || 0,
        },
      };
    });
  }

  /**
   * Đề trong `testIds` mà học viên đã nộp ít nhất một lượt — mọi mode / scope, kể cả nộp sớm hay chỉ làm
   * phần Listening (đã thấy đề). content-svc dùng để mở bộ từ vựng lấy từ đề đo sau khi học viên làm đề đó.
   */
  async getCompletedTestIds(userId: string, testIds: string[]) {
    if (!testIds.length) return { completed: [] };
    const rows: { testId: string }[] = await this.attemptRepository
      .createQueryBuilder('a')
      .select('DISTINCT a.test_id', 'testId')
      .where('a.user_id = :userId', { userId })
      .andWhere("a.status = 'submitted'")
      .andWhere('a.test_id IN (:...testIds)', { testIds })
      .getRawMany();
    return { completed: rows.map((r) => r.testId) };
  }

  async getUserAnalytics(userId: string) {
    const attempts = await this.attemptRepository.find({
      where: { userId, status: 'submitted' },
      order: { submittedAt: 'DESC' },
    });

    if (!attempts.length) {
      return {
        current_score: 0,
        predicted_score: 0,
        strengths: [],
        weaknesses: [],
      };
    }

    const attemptIds = attempts.map((a) => a.id);

    // Fetch scores for current_score
    const scoresResult = await this.attemptRepository.manager.query(
      `SELECT attempt_id, skill, score FROM practice_svc.attempt_scores WHERE attempt_id = ANY($1)`,
      [attemptIds],
    );

    let currentScore = 0;
    for (const attempt of attempts) {
      if (
        attempt.mode === 'full_test' ||
        attempt.mode === 'mini_test' ||
        attempt.mode === 'exam'
      ) {
        const totalScoreRow = scoresResult.find(
          (s: any) => s.attempt_id === attempt.id && s.skill === 'total',
        );
        if (totalScoreRow) {
          currentScore = totalScoreRow.score;
          break;
        }
      }
    }

    // Calculate strengths and weaknesses based on parts attempts
    const partsAttemptIds = attempts
      .filter((a) => a.scope?.startsWith('parts-'))
      .map((a) => a.id);

    let strengths: string[] = [];
    let weaknesses: string[] = [];

    let average_accuracy = 0.5; // default neutral
    if (partsAttemptIds.length > 0) {
      const statsResult = await this.attemptRepository.manager.query(
        `SELECT a.scope, 
                COUNT(*) as total_answered, 
                SUM(CASE WHEN ans.is_correct = true THEN 1 ELSE 0 END) as correct_count 
         FROM practice_svc.attempt_answers ans
         JOIN practice_svc.attempts a ON ans.attempt_id = a.id
         WHERE ans.attempt_id = ANY($1) 
         GROUP BY a.scope`,
        [partsAttemptIds],
      );

      const partAccuracy: Record<string, number> = {};
      let totalPartsAccuracy = 0;
      let partsCount = 0;

      statsResult.forEach((r: any) => {
        const correct = parseInt(r.correct_count || '0', 10);
        const total = parseInt(r.total_answered || '0', 10);
        const accuracy = total > 0 ? correct / total : 0;
        partAccuracy[r.scope] = accuracy;
        totalPartsAccuracy += accuracy;
        partsCount++;
      });

      if (partsCount > 0) {
        average_accuracy = totalPartsAccuracy / partsCount;
      }

      // Sort by accuracy
      const sortedParts = Object.entries(partAccuracy).sort(
        ([, a], [, b]) => b - a,
      );

      // Top 2 are strengths, bottom 2 are weaknesses
      strengths = sortedParts
        .slice(0, 2)
        .map(([scope]) => scope.replace('parts-', 'Part '));
      weaknesses = sortedParts
        .slice(-2)
        .map(([scope]) => scope.replace('parts-', 'Part '));
    }
    // Không đủ dữ liệu (chưa có bài luyện theo part) thì strengths/weaknesses
    // giữ nguyên mảng rỗng, không dùng giá trị giả ('Part 1'/'Part 5'...).

    let predictedScore = currentScore + (average_accuracy - 0.5) * 100;
    predictedScore = Math.max(0, Math.min(990, Math.round(predictedScore)));

    return {
      current_score: currentScore,
      predicted_score: predictedScore,
      strengths,
      weaknesses,
    };
  }

  async getDashboardAnalytics(
    userId: string,
    timeframe?: string,
    fromDate?: string,
    toDate?: string,
  ) {
    try {
      let tfCondition = '';
      if (timeframe === 'today')
        tfCondition = ' AND a.submitted_at >= CURRENT_DATE';
      else if (timeframe === 'week')
        tfCondition = " AND a.submitted_at >= CURRENT_DATE - INTERVAL '7 days'";
      else if (timeframe === 'month')
        tfCondition =
          " AND a.submitted_at >= CURRENT_DATE - INTERVAL '30 days'";
      else if (timeframe === 'custom' && fromDate && toDate) {
        // Basic SQL injection prevention: only allow YYYY-MM-DD
        const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
        if (dateRegex.test(fromDate) && dateRegex.test(toDate)) {
          tfCondition = ` AND a.submitted_at >= '${fromDate}' AND a.submitted_at <= '${toDate} 23:59:59'`;
        }
      }
      // analytics-svc chỉ cho chính chủ hoặc service nội bộ đọc /users/{id}/*
      const internalHeaders = {
        'x-internal-secret':
          process.env.INTERNAL_SECRET ?? 'lexgo-internal-secret-2026',
      };
      const dashRes = await fetch(
        `http://analytics-svc:8000/users/${userId}/dashboard-analytics`,
        { headers: internalHeaders },
      );
      const dashData = await dashRes.json();

      const statsRes = await fetch(
        `http://analytics-svc:8000/users/${userId}/skill-stats`,
        { headers: internalHeaders },
      );
      const statsData = await statsRes.json();

      // Initialize with default 0s for all 7 parts
      const skillData = [1, 2, 3, 4, 5, 6, 7].map((part) => ({
        skill: `Part ${part}`,
        score: 0,
        full: 100,
      }));

      let weakTopics: any[] = [];

      if (Array.isArray(statsData) && statsData.length > 0) {
        // /skill-stats trả cả dòng part-only lẫn dòng theo grammar/vocab/difficulty
        // (cùng chia sẻ part_id). skillData của radar chart chỉ được lấy từ dòng
        // part thuần (grammar_topic_id/vocab_topic_id/difficulty đều NULL), nếu
        // không sẽ bị ghi đè bởi accuracy theo chủ đề ngữ pháp/từ vựng.
        statsData
          .filter(
            (stat: any) =>
              !stat.grammar_topic_id &&
              !stat.vocab_topic_id &&
              !stat.difficulty,
          )
          .forEach((stat: any) => {
            const idx = stat.part_id - 1;
            if (idx >= 0 && idx < 7) {
              skillData[idx].score = Math.round(stat.accuracy || 0);
            }
          });

        if (dashData.weaknesses && dashData.weaknesses.length > 0) {
          weakTopics = dashData.weaknesses.map((w: any) => {
            return {
              id: w.id,
              name: w.name, // e.g. "Part 7"
              part: 'Kỹ năng yếu',
              err: 100 - Math.round(w.accuracy || 0),
              accuracy: Math.round(w.accuracy || 0),
              count: w.count || 0, // Số lần đã làm thật, từ analytics-svc (UserSkillStat.total_attempts)
              type: 'part',
              insight: w.insight,
            };
          });
        }
        if (
          dashData.grammar_weaknesses &&
          dashData.grammar_weaknesses.length > 0
        ) {
          dashData.grammar_weaknesses.forEach((g: any) => {
            weakTopics.push({
              id: g.id,
              name: g.name, // The real grammar topic name
              part: 'Ngữ pháp',
              err: 100 - Math.round(g.accuracy || 0),
              accuracy: Math.round(g.accuracy || 0),
              count: g.count || 0,
              type: 'grammar',
              insight: g.insight,
            });
          });
        }

        if (
          dashData.pacing_weaknesses &&
          dashData.pacing_weaknesses.length > 0
        ) {
          dashData.pacing_weaknesses.forEach((p: string, idx: number) => {
            weakTopics.push({
              name: `Vấn đề tốc độ ${idx + 1}`,
              part: p,
              err: 100, // Visual indicator
            });
          });
        }
      }
      // Không có dữ liệu thật thì weakTopics/timeManagementData giữ nguyên mảng rỗng
      // (không dùng "Vocabulary Part 5"/"Part 5 35s" giả).
      const timeManagementData = dashData.time_management_data || [];

      // ==========================================
      // Calculate Real Stats (Streak, Questions, Time, Vocab)
      // ==========================================

      // 1. Streak
      const streakRes = await this.attemptRepository.manager.query(
        `SELECT DISTINCT DATE(submitted_at) as submit_date 
         FROM practice_svc.attempts 
         WHERE user_id = $1 AND status = 'submitted'
         ORDER BY submit_date DESC`,
        [userId],
      );

      let streak = 0;
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const currentDateToCompare = new Date(today);
      for (const row of streakRes) {
        const submitDate = new Date(row.submit_date);
        submitDate.setHours(0, 0, 0, 0);

        const diffTime = currentDateToCompare.getTime() - submitDate.getTime();
        const diffDays = Math.round(diffTime / (1000 * 3600 * 24));

        if (diffDays === 0) {
          // Submitted today, streak is at least 1, we stay on today for next check? No, we step back one day
          if (streak === 0) streak = 1;
          currentDateToCompare.setDate(currentDateToCompare.getDate() - 1);
        } else if (diffDays === 1) {
          // Submitted yesterday (relative to current check)
          streak++;
          currentDateToCompare.setDate(currentDateToCompare.getDate() - 1);
        } else {
          // Break in streak
          break;
        }
      }

      // 2. Questions Done This Week (Last 7 days)
      const qDoneRes = await this.attemptRepository.manager.query(
        `SELECT COUNT(ans.id) as count
         FROM practice_svc.attempt_answers ans
         JOIN practice_svc.attempts a ON ans.attempt_id = a.id
         WHERE a.user_id = $1 ${tfCondition} AND a.submitted_at >= NOW() - INTERVAL '7 days'`,
        [userId],
      );
      const questionsDoneThisWeek = parseInt(qDoneRes[0]?.count || '0', 10);

      // 3. Study Time
      const timeRes = await this.attemptRepository.manager.query(
        `SELECT SUM(ans.time_spent_seconds) as total_seconds
         FROM practice_svc.attempt_answers ans
         JOIN practice_svc.attempts a ON ans.attempt_id = a.id
         WHERE a.user_id = $1 ${tfCondition}`,
        [userId],
      );
      const totalSeconds = parseInt(timeRes[0]?.total_seconds || '0', 10);
      const studyTimeHours = Math.floor(totalSeconds / 3600);
      const studyTimeMinutes = Math.floor((totalSeconds % 3600) / 60);
      const studyTimeStr = `${studyTimeHours}h ${studyTimeMinutes}m`;

      // 3b. Total questions done + overall accuracy (trang Thống kê)
      const accuracyRes = await this.attemptRepository.manager.query(
        `SELECT COUNT(ans.id) as total,
                SUM(CASE WHEN ans.is_correct = true THEN 1 ELSE 0 END) as correct
         FROM practice_svc.attempt_answers ans
         JOIN practice_svc.attempts a ON ans.attempt_id = a.id
         WHERE a.user_id = $1 ${tfCondition}`,
        [userId],
      );
      const totalQuestionsDone = parseInt(accuracyRes[0]?.total || '0', 10);
      const totalCorrectAnswers = parseInt(accuracyRes[0]?.correct || '0', 10);
      const overallAccuracy =
        totalQuestionsDone > 0
          ? Math.round((totalCorrectAnswers / totalQuestionsDone) * 100)
          : 0;

      // 4. New Vocab (Distinct Vocab Topics encountered)
      const vocabRes = await this.attemptRepository.manager.query(
        `SELECT COUNT(DISTINCT t.topic_id) as count
         FROM practice_svc.attempt_answers ans
         JOIN practice_svc.attempts a ON ans.attempt_id = a.id
         CROSS JOIN unnest(ans.vocab_topic_ids) AS t(topic_id)
         WHERE a.user_id = $1 ${tfCondition}`,
        [userId],
      );
      // 4. Vocab Review Count (Spaced Repetition) — tiến độ học từ thuộc content-svc, lấy qua API nội bộ
      // (cùng số với trang Từ vựng)
      const vocabSummary = await fetchVocabularySummary(userId);
      const vocabReviewCount = vocabSummary?.dueCount ?? 0;

      // Keep original newVocabCount as a fallback for the UI if needed
      const newVocabCount = parseInt(vocabRes[0]?.count || '0', 10);

      // 5. Detailed Stats by Part (part_number = số Part 1–7 lưu kèm lúc chấm)
      const partsRes = await this.attemptRepository.manager.query(
        `SELECT ans.part_number AS part_id, COUNT(ans.id) as count
         FROM practice_svc.attempt_answers ans
         JOIN practice_svc.attempts a ON ans.attempt_id = a.id
         WHERE a.user_id = $1 AND ans.part_number IS NOT NULL ${tfCondition}
         GROUP BY ans.part_number`,
        [userId],
      );

      const examsRes = await this.attemptRepository.manager.query(
        `SELECT COUNT(*) AS count FROM practice_svc.attempts a
         WHERE a.user_id = $1 AND a.status = 'submitted' AND a.mode = 'exam' ${tfCondition}`,
        [userId],
      );
      const examsDone = parseInt(examsRes[0]?.count || '0', 10);

      const partCounts = { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, p6: 0, p7: 0 };
      partsRes.forEach((row: any) => {
        const pId = parseInt(row.part_id);
        const count = parseInt(row.count);
        if (pId >= 1 && pId <= 7)
          partCounts[`p${pId}` as keyof typeof partCounts] = count;
      });

      const totalReading = partCounts.p5 + partCounts.p6 + partCounts.p7;
      const totalListening =
        partCounts.p1 + partCounts.p2 + partCounts.p3 + partCounts.p4;

      const detailedStats = {
        practice: {
          questionsDone: totalReading + totalListening,
          examsDone, // số lượt thi tính giờ (mode = exam) trong khoảng thời gian
        },
        reading: {
          total: totalReading,
          grammar: partCounts.p5,
          part5: partCounts.p5,
          part6: partCounts.p6,
          part7: partCounts.p7,
        },
        listening: {
          total: totalListening,
          part1: partCounts.p1,
          part2: partCounts.p2,
          part3: partCounts.p3,
          part4: partCounts.p4,
          dictation: 0,
        },
        vocab: {
          total: vocabReviewCount,
          learned: newVocabCount,
        },
      };

      // 6. Daily Progress (always for today, regardless of tfCondition)
      const dailyPartsRes = await this.attemptRepository.manager.query(
        `SELECT ans.part_number AS part_id, COUNT(ans.id) as count
         FROM practice_svc.attempt_answers ans
         JOIN practice_svc.attempts a ON ans.attempt_id = a.id
         WHERE a.user_id = $1 AND a.submitted_at >= CURRENT_DATE
           AND ans.part_number IS NOT NULL
         GROUP BY ans.part_number`,
        [userId],
      );

      const dailyPartCounts = {
        p1: 0,
        p2: 0,
        p3: 0,
        p4: 0,
        p5: 0,
        p6: 0,
        p7: 0,
      };
      dailyPartsRes.forEach((row: any) => {
        const pId = parseInt(row.part_id);
        const count = parseInt(row.count);
        if (pId >= 1 && pId <= 7)
          dailyPartCounts[`p${pId}` as keyof typeof dailyPartCounts] = count;
      });

      const dailyReading =
        dailyPartCounts.p5 + dailyPartCounts.p6 + dailyPartCounts.p7;
      const dailyListening =
        dailyPartCounts.p1 +
        dailyPartCounts.p2 +
        dailyPartCounts.p3 +
        dailyPartCounts.p4;

      // Từ vựng: số từ đã ôn / học hôm nay (flashcard, trắc nghiệm, gõ từ đều ghi last_reviewed_at)

      const dailyProgress = {
        reading: dailyReading,
        listening: dailyListening,
        practice: dailyReading + dailyListening,
        vocab: vocabSummary?.reviewedToday ?? 0,
      };

      const prevScoresResult = await this.attemptRepository.manager.query(
        `SELECT a.submitted_at, s.score 
         FROM practice_svc.attempts a
         JOIN practice_svc.attempt_scores s ON a.id = s.attempt_id
         WHERE a.user_id = $1 AND s.skill = 'total' AND a.status = 'submitted'
         ORDER BY a.submitted_at ASC`,
        [userId],
      );

      const weeklyProgress: any[] = [];
      if (prevScoresResult.length > 0) {
        // Group by week
        const weeksMap = new Map<string, number[]>();
        prevScoresResult.forEach((row: any) => {
          const date = new Date(row.submitted_at);
          // Get week string e.g. "Tuần 1 T9"
          const weekStr = `Tuần ${Math.ceil(date.getDate() / 7)} T${date.getMonth() + 1}`;
          if (!weeksMap.has(weekStr)) weeksMap.set(weekStr, []);
          weeksMap.get(weekStr)!.push(Number(row.score));
        });

        for (const [week, scores] of weeksMap.entries()) {
          const avgScore = Math.round(
            scores.reduce((a, b) => a + b, 0) / scores.length,
          );
          weeklyProgress.push({ d: week, score: avgScore });
        }
      }
      // Chưa có bài full/mini test nào thì weeklyProgress giữ nguyên mảng rỗng
      // (không dùng "Tuần 1"/"Tuần 2" = 0 giả).

      return {
        detailedStats,
        dailyProgress,
        currentScore: dashData.current_score || 0,
        skillData,
        weakTopics,
        streak,
        questionsDoneThisWeek,
        studyTimeStr,
        totalQuestionsDone,
        overallAccuracy,
        newVocabCount,
        vocabReviewCount,
        progressData:
          weeklyProgress.length > 0
            ? weeklyProgress
            : dashData.progress_data || [],
        timeManagementData,
      };
    } catch (e) {
      this.logger.error(
        `Failed to fetch dashboard data from analytics-svc: ${e}`,
      );

      // Fallback
      return {
        currentScore: 0,
        skillData: [1, 2, 3, 4, 5, 6, 7].map((part) => ({
          skill: `Part ${part}`,
          score: 0,
          full: 100,
        })),
        weakTopics: [],
        streak: 0,
        questionsDoneThisWeek: 0,
        studyTimeStr: '0h 0m',
        totalQuestionsDone: 0,
        overallAccuracy: 0,
        newVocabCount: 0,
        vocabReviewCount: 0,
        progressData: [],
        timeManagementData: [],
      };
    }
  }

  async getLearningJourneyTimeline(userId: string) {
    const attempts = await this.attemptRepository.find({
      where: { userId, status: 'submitted' },
      order: { submittedAt: 'DESC' },
      take: 15,
    });

    if (!attempts.length) return [];

    const timeline: any[] = [];
    for (let i = 0; i < attempts.length; i++) {
      const attempt = attempts[i];
      try {
        const details = await this.getAttemptDetails(attempt.id, userId);

        const mistakes: string[] = [];
        if (details.grammarMissed && details.grammarMissed.length > 0) {
          mistakes.push(
            `Sai ${details.grammarMissed[0].count} câu ngữ pháp (${details.grammarMissed[0].topic})`,
          );
        }
        if (details.slowQuestions && details.slowQuestions.length > 0) {
          mistakes.push(
            `Xử lý chậm ở Part ${details.slowQuestions[0].part_id}`,
          );
        }
        // Đa số câu hỏi chưa được gắn chủ đề ngữ pháp, nên 2 rule trên thường không bắt
        // được câu sai thật. weakestPart tính trên toàn bộ câu trả lời của attempt (không
        // cần gắn topic) nên luôn có dữ liệu khi accuracy Part đó thấp — tránh hiển thị
        // "Hoàn thành tốt" cho những bài làm sai nhiều nhưng câu sai không gắn ngữ pháp.
        if (details.weakestPart && details.weakestPart.accuracy < 70) {
          mistakes.push(
            `Yếu Part ${details.weakestPart.partId} (${details.weakestPart.accuracy}% đúng trên ${details.weakestPart.total} câu)`,
          );
        }

        let scoreDelta = 0;
        const prevAttempt = attempts
          .slice(i + 1)
          .find(
            (a) =>
              a.mode === attempt.mode &&
              (a.scope === attempt.scope || attempt.mode === 'full_test'),
          );

        if (prevAttempt) {
          const prevScoresResult = await this.attemptRepository.manager.query(
            `SELECT score FROM practice_svc.attempt_scores WHERE attempt_id = $1 AND skill = 'total'`,
            [prevAttempt.id],
          );
          const prevScore = Number(prevScoresResult[0]?.score) || 0;
          scoreDelta = (details.scores.total || 0) - prevScore;
        }

        timeline.push({
          id: attempt.id,
          date: attempt.submittedAt,
          mode: attempt.mode,
          scope: attempt.scope,
          score: details.scores.total || 0,
          scoreDelta: scoreDelta,
          hasPrev: !!prevAttempt,
          mistakes: mistakes,
        });
      } catch (err) {
        this.logger.error(
          `Failed to get details for attempt ${attempt.id}`,
          err,
        );
      }
    }

    return timeline;
  }
}
