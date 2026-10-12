import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VocabularyController } from './vocabulary.controller';
import { VocabularySetsController } from './vocabulary-sets.controller';
import { VocabularyService } from './vocabulary.service';
import { VocabularyReminderService } from './vocabulary-reminder.service';
import { Vocabulary } from './entities/vocabulary.entity';
import { VocabularySet } from './entities/vocabulary-set.entity';
import { VocabTopic } from '../taxonomy/entities/vocab-topic.entity';
import { UserVocabularyProgress } from './entities/user-vocabulary-progress.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Vocabulary,
      VocabularySet,
      VocabTopic,
      UserVocabularyProgress,
    ]),
  ],
  controllers: [VocabularyController, VocabularySetsController],
  providers: [VocabularyService, VocabularyReminderService],
  exports: [VocabularyService],
})
export class VocabularyModule {}
