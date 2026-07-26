import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UvocabularyController } from './vocabulary.controller';
import { VocabularySetsController } from './vocabulary-sets.controller';
import { UvocabularyService } from './vocabulary.service';
import { Vocabulary } from './entities/vocabulary.entity';
import { VocabularySet } from './entities/vocabulary-set.entity';
import { VocabTopic } from '../taxonomy/entities/vocab-topic.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Vocabulary, VocabularySet, VocabTopic]),
  ],
  controllers: [UvocabularyController, VocabularySetsController],
  providers: [UvocabularyService],
  exports: [UvocabularyService],
})
export class UvocabularyModule {}
