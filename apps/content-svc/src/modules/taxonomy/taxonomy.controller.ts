import { Controller, Get, Query } from '@nestjs/common';
import { UtaxonomyService } from './taxonomy.service';

/**
 * TaxonomyController — Public endpoints để FE lấy lookup data cho dropdowns/filters.
 * Không yêu cầu authentication — ai cũng có thể đọc.
 */
@Controller('taxonomy')
export class UtaxonomyController {
  constructor(private readonly taxonomyService: UtaxonomyService) {}

  @Get('exams')
  getExams() {
    return this.taxonomyService.findAllExams();
  }

  @Get('parts')
  getParts(@Query('examId') examId?: string) {
    return this.taxonomyService.findAllParts(examId ? +examId : undefined);
  }

  @Get('question-types')
  getQuestionTypes() {
    return this.taxonomyService.findAllQuestionTypes();
  }

  @Get('question-formats')
  getQuestionFormats() {
    return this.taxonomyService.findAllQuestionFormats();
  }

  @Get('passage-types')
  getPassageTypes() {
    return this.taxonomyService.findAllPassageTypes();
  }

  @Get('grammar-topics')
  getGrammarTopics() {
    return this.taxonomyService.findAllGrammarTopics();
  }

  @Get('vocab-topics')
  getVocabTopics() {
    return this.taxonomyService.findAllVocabTopics();
  }
}
