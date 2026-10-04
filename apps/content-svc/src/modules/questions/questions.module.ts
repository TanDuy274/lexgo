import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QuestionsController } from './questions.controller';
import { QuestionsService } from './questions.service';
import { QuestionTranslationsController } from './question-translations.controller';
import { QuestionTranslationsService } from './question-translations.service';
import { QuestionFactsController } from './question-facts.controller';
import { QuestionFactsService } from './question-facts.service';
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
  // Controller bản dịch đứng trước để route internal/translations không rơi vào :id của QuestionsController
  controllers: [
    QuestionTranslationsController,
    QuestionsController,
    QuestionFactsController,
  ],
  providers: [
    QuestionsService,
    QuestionTranslationsService,
    QuestionFactsService,
  ],
  exports: [QuestionsService],
})
export class QuestionsModule {}
