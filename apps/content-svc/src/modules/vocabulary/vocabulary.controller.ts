import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Req,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { VocabularyService } from './vocabulary.service';
import { CreateVocabularyDto } from './dto/create-vocabulary.dto';
import { UpdateVocabularyDto } from './dto/update-vocabulary.dto';
import { VocabularyFilterDto } from './dto/vocabulary-filter.dto';
import { ReviewVocabularyDto } from './dto/review-vocabulary.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { EvaluateVocabularyDto } from './dto/evaluate-vocabulary.dto';
import { Headers, UnauthorizedException } from '@nestjs/common';

@Controller('vocabulary')
export class VocabularyController {
  constructor(private readonly vocabularyService: VocabularyService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  create(@Body() dto: CreateVocabularyDto) {
    return this.vocabularyService.createVocab(dto);
  }

  @Post('batch')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  batchCreate(@Body() dtos: CreateVocabularyDto[]) {
    return this.vocabularyService.batchCreate(dtos);
  }

  @Get('existing-words')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  getExistingWords(@Query('topicId') topicId?: number) {
    return this.vocabularyService.getExistingWords(topicId);
  }

  @Get('internal/existing-words')
  getExistingWordsInternal(
    @Headers('x-internal-secret') secret: string,
    @Query('topicId') topicId?: number,
  ) {
    if (secret !== (process.env.INTERNAL_SECRET || 'lexgo-internal-secret-2026')) {
      throw new UnauthorizedException('Invalid internal secret');
    }
    return this.vocabularyService.getExistingWords(topicId);
  }

  @Patch('internal/:id/audio')
  updateAudioInternal(
    @Headers('x-internal-secret') secret: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body('audioUrl') audioUrl: string,
  ) {
    if (secret !== (process.env.INTERNAL_SECRET || 'lexgo-internal-secret-2026')) {
      throw new UnauthorizedException('Invalid internal secret');
    }
    return this.vocabularyService.updateVocab(id, { audioUrl });
  }

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  findAll(@Query() filter: VocabularyFilterDto, @Req() req: any) {
    const roles: string[] = req.user?.roles ?? [];
    return this.vocabularyService.findAllVocab(filter, roles);
  }

  // Route tĩnh phải khai báo trước ':id', nếu không bị ParseUUIDPipe chặn (400)
  @Get('my-stats')
  @UseGuards(JwtAuthGuard)
  getMyStats(@Req() req: any) {
    return this.vocabularyService.getMyStats(req.user.sub);
  }

  @Get('due')
  @UseGuards(JwtAuthGuard)
  getDue(@Req() req: any) {
    return this.vocabularyService.getDueVocabulary(req.user.sub);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    const roles: string[] = req.user?.roles ?? [];
    return this.vocabularyService.findOneVocab(id, roles);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVocabularyDto,
  ) {
    return this.vocabularyService.updateVocab(id, dto);
  }

  @Patch(':id/review')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewVocabularyDto,
  ) {
    return this.vocabularyService.reviewVocab(id, dto.status);
  }

  @Post('evaluate')
  @UseGuards(JwtAuthGuard)
  evaluate(
    @Body() dto: EvaluateVocabularyDto,
    @Req() req: any,
  ) {
    return this.vocabularyService.evaluateVocabulary(
      req.user.sub,
      dto.vocabularyId,
      dto.quality,
    );
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.vocabularyService.removeVocab(id);
  }
}
