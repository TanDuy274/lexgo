import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Attempt } from './entities/attempt.entity';
import { AttemptAnswer } from './entities/attempt-answer.entity';
import { SubmitAttemptDto } from './dto/submit-attempt.dto';
import { UscoringService } from '../scoring/scoring.service';
import { LearningPathsService } from '../learning-paths/learning-paths.service';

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
  ) {}

  async submitAttempt(dto: SubmitAttemptDto, userId: string) {
    // 1. Create Attempt record
    const attempt = this.attemptRepository.create({
      userId,
      testId: dto.examId,
      mode: dto.mode,
      scope: dto.scope,
      status: 'submitted',
      submittedAt: new Date(dto.submittedAt || Date.now()),
      // Note: startedAt would normally be fetched from an existing 'in_progress' attempt,
      // but here we just set it to the past for testing purposes if not tracked.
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
    const scores = await this.scoringService.scoreAttempt(savedAttempt.id);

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

    return {
      success: true,
      attemptId: savedAttempt.id,
      scores,
    };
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
        scoresResult.find((s: any) => s.skill === 'listening')?.score || 0,
      reading: scoresResult.find((s: any) => s.skill === 'reading')?.score || 0,
      total: scoresResult.find((s: any) => s.skill === 'total')?.score || 0,
    };

    const answers = await this.attemptAnswerRepository.find({
      where: { attempt: { id: attemptId } },
    });

    return {
      attempt,
      scores,
      answers,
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

    // Fetch correct answers count for parts attempts
    const partsAttemptIds = attempts
      .filter((a) => a.scope?.startsWith('parts-'))
      .map((a) => a.id);
    let partsStats: Record<string, { correct: number; total: number }> = {};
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
            attemptScores.find((s: any) => s.skill === 'listening')?.score || 0,
          reading:
            attemptScores.find((s: any) => s.skill === 'reading')?.score || 0,
          total:
            attemptScores.find((s: any) => s.skill === 'total')?.score || 0,
          partsCorrect: partsStats[attempt.id]?.correct || 0,
          partsTotal: partsStats[attempt.id]?.total || 0,
        },
      };
    });
  }

  async getUserAnalytics(userId: string) {
    const attempts = await this.attemptRepository.find({
      where: { userId, status: 'submitted' },
      order: { submittedAt: 'DESC' },
    });

    if (!attempts.length) {
      return {
        current_score: 0,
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
      statsResult.forEach((r: any) => {
        const correct = parseInt(r.correct_count || '0', 10);
        const total = parseInt(r.total_answered || '0', 10);
        const accuracy = total > 0 ? correct / total : 0;
        partAccuracy[r.scope] = accuracy;
      });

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

      // If we don't have enough parts, fallback
      if (strengths.length === 0) strengths = ['Part 1', 'Part 5'];
      if (weaknesses.length === 0) weaknesses = ['Part 3', 'Part 7'];
    } else {
      // Default mock if no parts data
      strengths = ['Part 1', 'Part 5'];
      weaknesses = ['Part 3', 'Part 7'];
    }

    return {
      current_score: currentScore,
      strengths,
      weaknesses,
    };
  }

  async getDashboardAnalytics(userId: string) {
    // Re-use logic to get base data
    const analytics = await this.getUserAnalytics(userId);

    // Default mock data for radar chart and weak topics
    // In a full implementation, we'd query content-svc to get question-part mapping for full tests
    const skillData = [
      { skill: 'Part 1', score: 88, full: 100 },
      { skill: 'Part 2', score: 72, full: 100 },
      { skill: 'Part 3', score: 65, full: 100 },
      { skill: 'Part 4', score: 58, full: 100 },
      { skill: 'Part 5', score: 78, full: 100 },
      { skill: 'Part 6', score: 70, full: 100 },
      { skill: 'Part 7', score: 61, full: 100 },
    ];

    // Modify skillData based on strengths and weaknesses
    if (analytics.strengths.length > 0 || analytics.weaknesses.length > 0) {
      skillData.forEach((item) => {
        if (analytics.strengths.includes(item.skill)) {
          item.score = Math.min(100, item.score + 15);
        } else if (analytics.weaknesses.includes(item.skill)) {
          item.score = Math.max(0, item.score - 15);
        }
      });
    }

    const weakTopics = analytics.weaknesses.map((w, idx) => ({
      name: `Phần cần cải thiện ${idx + 1}`,
      part: w,
      err: Math.floor(Math.random() * 30) + 40, // 40-70% error rate
      count: Math.floor(Math.random() * 20) + 10,
    }));

    if (weakTopics.length === 0) {
      weakTopics.push({
        name: 'Vocabulary',
        part: 'Part 5',
        err: 68,
        count: 24,
      });
      weakTopics.push({
        name: 'Reading Comprehension',
        part: 'Part 7',
        err: 61,
        count: 31,
      });
    }

    return {
      currentScore: analytics.current_score,
      skillData,
      weakTopics,
    };
  }
}
