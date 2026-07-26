import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UtaxonomyController } from './taxonomy.controller';
import { UtaxonomyService } from './taxonomy.service';
import { Exam } from './entities/exam.entity';
import { Part } from './entities/part.entity';
import { QuestionType } from './entities/question-type.entity';
import { QuestionFormat } from './entities/question-format.entity';
import { PassageType } from './entities/passage-type.entity';
import { GrammarTopic } from './entities/grammar-topic.entity';
import { VocabTopic } from './entities/vocab-topic.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Exam,
      Part,
      QuestionType,
      QuestionFormat,
      PassageType,
      GrammarTopic,
      VocabTopic,
    ]),
  ],
  controllers: [UtaxonomyController],
  providers: [UtaxonomyService],
  exports: [UtaxonomyService, TypeOrmModule],
})
export class UtaxonomyModule {}
