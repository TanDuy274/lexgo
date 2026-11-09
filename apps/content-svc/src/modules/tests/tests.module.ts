import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TestsController } from './tests.controller';
import { TestsService } from './tests.service';
import { Test } from './entities/test.entity';
import { TestQuestion } from './entities/test-question.entity';
import { TestPassage } from './entities/test-passage.entity';
import { Question } from '../questions/entities/question.entity';
import { Choice } from '../questions/entities/choice.entity';
import { Exam } from '../taxonomy/entities/exam.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Test,
      TestQuestion,
      TestPassage,
      Question,
      Choice,
      Exam,
    ]),
  ],
  controllers: [TestsController],
  providers: [TestsService],
  exports: [TestsService],
})
export class TestsModule {}
