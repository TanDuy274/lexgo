import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { TaxonomyService } from './taxonomy.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';

/**
 * TaxonomyController — Public endpoints để FE lấy lookup data cho dropdowns/filters.
 * Không yêu cầu authentication — ai cũng có thể đọc.
 */
@Controller('taxonomy')
export class TaxonomyController {
  constructor(private readonly taxonomyService: TaxonomyService) {}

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

  /** Số câu / đoạn đang dùng mỗi nhãn, câu thiếu nhãn theo Part (trang Phân loại) */
  @Get('usage')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('taxonomy.manage')
  getUsage() {
    return this.taxonomyService.usage();
  }

  @Post('vocab-topics')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('taxonomy.manage')
  createVocabTopic(
    @Body() data: { code: string; name: string; language?: string },
  ) {
    return this.taxonomyService.createVocabTopic(data);
  }

  @Patch('vocab-topics/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('taxonomy.manage')
  updateVocabTopic(
    @Param('id') id: string,
    @Body() data: { code?: string; name?: string; language?: string },
  ) {
    return this.taxonomyService.updateVocabTopic(+id, data);
  }

  @Delete('vocab-topics/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('taxonomy.manage')
  deleteVocabTopic(@Param('id') id: string) {
    return this.taxonomyService.deleteVocabTopic(+id);
  }
}
