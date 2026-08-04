import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UattemptsController } from './attempts.controller';
import { UattemptsService } from './attempts.service';
import { Attempt } from './entities/attempt.entity';
import { AttemptAnswer } from './entities/attempt-answer.entity';
import { UscoringModule } from '../scoring/scoring.module';

@Module({
  imports: [TypeOrmModule.forFeature([Attempt, AttemptAnswer]), UscoringModule],
  controllers: [UattemptsController],
  providers: [UattemptsService],
  exports: [UattemptsService],
})
export class UattemptsModule {}
