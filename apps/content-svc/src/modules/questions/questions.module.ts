import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QuestionsController } from './questions.controller';
import { QuestionsService } from './questions.service';
import { Question } from './entities/question.entity';
import { Choice } from './entities/choice.entity';
import { Passage } from './entities/passage.entity';
import { QuestionRevision } from './entities/question-revision.entity';
import { Part } from '../taxonomy/entities/part.entity';
import { QuestionType } from '../taxonomy/entities/question-type.entity';
import { GrammarTopic } from '../taxonomy/entities/grammar-topic.entity';
import { VocabTopic } from '../taxonomy/entities/vocab-topic.entity';
import { QuestionFormat } from '../taxonomy/entities/question-format.entity';
import { PassageType } from '../taxonomy/entities/passage-type.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Question,
      Choice,
      Passage,
      QuestionRevision,
      Part,
      QuestionType,
      GrammarTopic,
      VocabTopic,
      QuestionFormat,
      PassageType,
    ]),
  ],
  controllers: [QuestionsController],
  providers: [QuestionsService],
  exports: [QuestionsService],
})
export class QuestionsModule {}
