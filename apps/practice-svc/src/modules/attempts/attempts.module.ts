import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UattemptsController } from './attempts.controller';
import { UattemptsService } from './attempts.service';
import { Attempt } from './entities/attempt.entity';
import { AttemptAnswer } from './entities/attempt-answer.entity';
import { UscoringModule } from '../scoring/scoring.module';

import { LearningPathsModule } from '../learning-paths/learning-paths.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Attempt, AttemptAnswer]),
    UscoringModule,
    LearningPathsModule,
  ],
  controllers: [UattemptsController],
  providers: [UattemptsService],
  exports: [UattemptsService],
})
export class UattemptsModule {}
