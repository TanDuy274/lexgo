import { Body, Controller, Get, Patch, Query, UseGuards } from '@nestjs/common';
import { InternalOrStaffGuard } from '../../common/guards/internal-or-staff.guard';
import { QuestionTranslationsService } from './question-translations.service';
import {
  ApplyTranslationsDto,
  ApplyTranscriptsDto,
} from './dto/apply-translations.dto';

/**
 * Bổ sung bản dịch (ai-svc `scripts/fill_translations.py`) và transcript bài nghe (ai-svc
 * `scripts/fill_transcripts.py`) còn thiếu. Nội bộ hoặc admin / content manager.
 */
@Controller('questions/internal')
@UseGuards(InternalOrStaffGuard)
export class QuestionTranslationsController {
  constructor(private readonly translations: QuestionTranslationsService) {}

  /** GET ?limit=&pool=exam|practice — câu / phương án / đoạn còn thiếu bản dịch */
  @Get('translations/missing')
  missing(@Query('limit') limit?: string, @Query('pool') pool?: string) {
    return this.translations.findMissing({
      limit: limit ? Number(limit) : undefined,
      pool: pool === 'exam' || pool === 'practice' ? pool : undefined,
    });
  }

  @Patch('translations')
  apply(@Body() dto: ApplyTranslationsDto) {
    return this.translations.apply(dto);
  }

  /** GET ?limit= — bài nghe Part 3/4 có audio nhưng chưa có transcript */
  @Get('transcripts/missing')
  missingTranscripts(@Query('limit') limit?: string) {
    return this.translations.findMissingTranscripts(
      limit ? Number(limit) : undefined,
    );
  }

  @Patch('transcripts')
  applyTranscripts(@Body() dto: ApplyTranscriptsDto) {
    return this.translations.applyTranscripts(dto);
  }
}
