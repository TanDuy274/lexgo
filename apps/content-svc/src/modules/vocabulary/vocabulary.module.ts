import { Module } from '@nestjs/common';
import { UvocabularyController } from './vocabulary.controller';
import { UvocabularyService } from './vocabulary.service';

@Module({
  controllers: [UvocabularyController],
  providers: [UvocabularyService],
  exports: [UvocabularyService],
})
export class UvocabularyModule {}
