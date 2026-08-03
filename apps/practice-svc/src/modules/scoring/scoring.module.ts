import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UscoringController } from './scoring.controller';
import { UscoringService } from './scoring.service';
import { AttemptScore } from './entities/attempt-score.entity';
import { ScoreConversionTable } from './entities/score-conversion-table.entity';
import { Attempt } from '../attempts/entities/attempt.entity';
import { AttemptAnswer } from '../attempts/entities/attempt-answer.entity';
import { AttemptAnswerGrading } from '../attempts/entities/attempt-answer-grading.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AttemptScore,
      ScoreConversionTable,
      Attempt,
      AttemptAnswer,
      AttemptAnswerGrading,
    ]),
  ],
  controllers: [UscoringController],
  providers: [UscoringService],
  exports: [UscoringService],
})
export class UscoringModule {}
