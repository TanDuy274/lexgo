import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Attempt } from './entities/attempt.entity';
import { AttemptAnswer } from './entities/attempt-answer.entity';
import { SubmitAttemptDto } from './dto/submit-attempt.dto';
import { UscoringService } from '../scoring/scoring.service';

@Injectable()
export class UattemptsService {
  private readonly logger = new Logger(UattemptsService.name);

  constructor(
    @InjectRepository(Attempt)
    private readonly attemptRepository: Repository<Attempt>,
    @InjectRepository(AttemptAnswer)
    private readonly attemptAnswerRepository: Repository<AttemptAnswer>,
    private readonly scoringService: UscoringService,
  ) {}

  async submitAttempt(dto: SubmitAttemptDto, userId: string) {
    // 1. Create Attempt record
    const attempt = this.attemptRepository.create({
      userId,
      testId: dto.examId,
      mode: dto.mode,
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

    this.logger.log(`Successfully submitted attempt ${savedAttempt.id} for user ${userId}`);

    // 4. Trigger auto-scoring synchronously
    const scores = await this.scoringService.scoreAttempt(savedAttempt.id);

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
      [attemptId]
    );
    
    const scores = {
      listening: scoresResult.find((s: any) => s.skill === 'listening')?.score || 0,
      reading: scoresResult.find((s: any) => s.skill === 'reading')?.score || 0,
      total: scoresResult.find((s: any) => s.skill === 'total')?.score || 0,
    };
    
    return {
      attempt,
      scores,
    };
  }
}
