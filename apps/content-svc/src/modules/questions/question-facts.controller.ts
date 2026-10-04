import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { InternalSecretGuard } from '../../common/guards/internal-secret.guard';
import { QuestionFactsService } from './question-facts.service';
import { GradingRequestDto, QuestionIdsDto } from './dto/question-facts.dto';

/**
 * API nội bộ cho practice-svc / analytics-svc (bắt buộc x-internal-secret).
 * Hợp đồng: docs/api-contracts/content-internal.md.
 */
@Controller('internal')
@UseGuards(InternalSecretGuard)
export class QuestionFactsController {
  constructor(private readonly facts: QuestionFactsService) {}

  /** POST /internal/grading { testId?, questionIds } — dữ liệu chấm bài */
  @Post('grading')
  @HttpCode(200)
  grading(@Body() dto: GradingRequestDto) {
    return this.facts.grading(dto.questionIds, dto.testId);
  }

  /** POST /internal/questions/pools { ids } → { exam: [id thuộc kho đề đo] } */
  @Post('questions/pools')
  @HttpCode(200)
  pools(@Body() dto: QuestionIdsDto) {
    return this.facts.examPoolIds(dto.ids);
  }

  /** GET /internal/questions/practice-pool-counts → { byPart, byGrammarTopic } */
  @Get('questions/practice-pool-counts')
  practicePoolCounts() {
    return this.facts.practicePoolCounts();
  }
}
