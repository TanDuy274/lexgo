import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UtestsController } from './tests.controller';
import { UtestsService } from './tests.service';
import { Test } from './entities/test.entity';
import { Question } from '../questions/entities/question.entity';
import { Choice } from '../questions/entities/choice.entity';
import { Exam } from '../taxonomy/entities/exam.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Test, Question, Choice, Exam]),
  ],
  controllers: [UtestsController],
  providers: [UtestsService],
  exports: [UtestsService],
})
export class UtestsModule {}
