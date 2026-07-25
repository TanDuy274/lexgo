import { Controller } from '@nestjs/common';
import { UvocabularyService } from './vocabulary.service';

@Controller('vocabulary')
export class UvocabularyController {
  constructor(private readonly uvocabularyService: UvocabularyService) {}
}
