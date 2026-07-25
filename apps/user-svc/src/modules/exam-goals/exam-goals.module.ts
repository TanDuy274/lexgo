import { Module } from '@nestjs/common';
import { UexamUgoalsController } from './exam-goals.controller';
import { UexamUgoalsService } from './exam-goals.service';

@Module({
  controllers: [UexamUgoalsController],
  providers: [UexamUgoalsService],
  exports: [UexamUgoalsService],
})
export class UexamUgoalsModule {}
