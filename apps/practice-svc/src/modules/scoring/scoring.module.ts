import { Module } from '@nestjs/common';
import { UscoringController } from './scoring.controller';
import { UscoringService } from './scoring.service';

@Module({
  controllers: [UscoringController],
  providers: [UscoringService],
  exports: [UscoringService],
})
export class UscoringModule {}
