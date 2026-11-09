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
  Headers,
  ParseUUIDPipe,
  UnauthorizedException,
  UseGuards,
  HttpCode,
} from '@nestjs/common';
import { VocabularyService } from './vocabulary.service';
import { CreateVocabularyDto } from './dto/create-vocabulary.dto';
import { UpdateVocabularyDto } from './dto/update-vocabulary.dto';
import { VocabularyFilterDto } from './dto/vocabulary-filter.dto';
import {
  BulkReviewVocabularyDto,
  ReviewVocabularyDto,
} from './dto/review-vocabulary.dto';
import { EvaluateVocabularyDto } from './dto/evaluate-vocabulary.dto';
import { StudyQueryDto } from './dto/study-query.dto';
import { UpdatePersonalVocabDto } from './dto/update-personal-vocab.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';

@Controller('vocabulary')
export class VocabularyController {
  constructor(private readonly vocabularyService: VocabularyService) {}

  // ── Kho chung (staff) ──

  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('vocabulary.manage')
  create(@Body() dto: CreateVocabularyDto, @Req() req: any) {
    return this.vocabularyService.createVocab(dto, req.user.permissions ?? []);
  }

  @Post('batch')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('vocabulary.manage')
  batchCreate(@Body() dtos: CreateVocabularyDto[]) {
    return this.vocabularyService.batchCreate(dtos);
  }

  /**
   * POST /vocabulary/from-questions { ids } — từ trong kho chung (đã duyệt) xuất hiện trong các câu
   * (học viên làm sai) → gợi ý ôn sau bài (FR-16). Chỉ đọc; tối đa 200 câu, trả tối đa 30 từ.
   */
  @Post('from-questions')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  fromQuestions(@Body() body: { ids?: string[] }) {
    return this.vocabularyService.wordsInQuestions(body?.ids ?? []);
  }

  @Get('existing-words')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('vocabulary.manage')
  getExistingWords(@Query('topicId') topicId?: number) {
    return this.vocabularyService.getExistingWords(topicId);
  }

  @Get('internal/existing-words')
  getExistingWordsInternal(
    @Headers('x-internal-secret') secret: string,
    @Query('topicId') topicId?: number,
  ) {
    this.assertInternal(secret);
    return this.vocabularyService.getExistingWords(topicId);
  }

  /**
   * Tóm tắt học từ của một học viên cho dashboard practice-svc (cùng số với trang Từ vựng):
   * { total, mastered, reviewing, learning, dueCount, reviewedToday }
   */
  @Get('internal/users/:userId/summary')
  userSummaryInternal(
    @Headers('x-internal-secret') secret: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    this.assertInternal(secret);
    return this.vocabularyService.getMyStats(userId);
  }

  /** Từ kho chung còn thiếu bản dịch ví dụ / từ liên quan (script ai-svc fill_vocab_details.py) */
  @Get('internal/missing-details')
  missingDetailsInternal(
    @Headers('x-internal-secret') secret: string,
    @Query('limit') limit?: string,
  ) {
    this.assertInternal(secret);
    return this.vocabularyService.findMissingDetails(Number(limit) || 200);
  }

  /** Ghi bản dịch ví dụ / từ liên quan, chỉ vào ô đang trống (không đè chỗ admin đã soạn) */
  @Patch('internal/:id/details')
  fillDetailsInternal(
    @Headers('x-internal-secret') secret: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVocabularyDto,
  ) {
    this.assertInternal(secret);
    return this.vocabularyService.fillDetails(id, dto);
  }

  /** Ghi một giọng đọc (accent: us / uk / cn / jp…; bỏ trống = giọng chính → cả audio_url) */
  @Patch('internal/:id/audio')
  updateAudioInternal(
    @Headers('x-internal-secret') secret: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body('audioUrl') audioUrl: string,
    @Body('accent') accent?: string,
  ) {
    this.assertInternal(secret);
    return this.vocabularyService.setAudioVariant(id, audioUrl, accent);
  }

  /** Phiên âm theo giọng của từ kho chung (script ai-svc fill_vocab_pronunciations.py) */
  @Get('internal/pronunciation-status')
  pronunciationStatusInternal(
    @Headers('x-internal-secret') secret: string,
    @Query('limit') limit?: string,
  ) {
    this.assertInternal(secret);
    return this.vocabularyService.pronunciationStatus(Number(limit) || 1000);
  }

  /** Ghi phiên âm theo giọng { us, uk }; mặc định chỉ điền giọng trống, overwrite=1 thì ghi đè */
  @Patch('internal/:id/pronunciation')
  updatePronunciationInternal(
    @Headers('x-internal-secret') secret: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body('variants') variants: Record<string, string | null>,
    @Query('overwrite') overwrite?: string,
  ) {
    this.assertInternal(secret);
    return this.vocabularyService.setPronunciationVariants(
      id,
      variants ?? {},
      overwrite === '1',
    );
  }

  @Get('internal/audio-status')
  audioStatusInternal(
    @Headers('x-internal-secret') secret: string,
    @Query('limit') limit?: string,
  ) {
    this.assertInternal(secret);
    return this.vocabularyService.audioStatus(Number(limit) || 1000);
  }

  /** Admin: dải số liệu kho từ (thiếu audio / ví dụ, chưa vào bộ, số học viên) */
  @Get('admin/stats')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('vocabulary.manage')
  adminStats() {
    return this.vocabularyService.adminStats();
  }

  /** Admin: từ học viên tự lưu nhiều mà kho chung chưa có */
  @Get('admin/popular-saved')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('vocabulary.manage')
  popularSaved(@Query('limit') limit?: string) {
    return this.vocabularyService.popularSavedWords(Number(limit) || 20);
  }

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  findAll(@Query() filter: VocabularyFilterDto, @Req() req: any) {
    return this.vocabularyService.findAllVocab(
      filter,
      req.user?.permissions ?? [],
    );
  }

  // ── Học & ôn tập (route tĩnh khai báo trước ':id', nếu không bị ParseUUIDPipe chặn 400) ──

  @Get('my-stats')
  @UseGuards(JwtAuthGuard)
  getMyStats(@Req() req: any) {
    return this.vocabularyService.getMyStats(req.user.sub);
  }

  /** Ôn tập hôm nay: từ đến hạn trên mọi bộ */
  @Get('due')
  @UseGuards(JwtAuthGuard)
  getDue(@Req() req: any) {
    return this.vocabularyService.getDueVocabulary(req.user.sub);
  }

  /** Phiên học của một bộ: từ đến hạn + từ mới */
  @Get('study')
  @UseGuards(JwtAuthGuard)
  getStudySession(@Query() query: StudyQueryDto, @Req() req: any) {
    return this.vocabularyService.getStudySession(
      query.setId,
      req.user.sub,
      req.user.permissions ?? [],
      query.newLimit,
    );
  }

  @Post('evaluate')
  @UseGuards(JwtAuthGuard)
  evaluate(@Body() dto: EvaluateVocabularyDto, @Req() req: any) {
    return this.vocabularyService.evaluateVocabulary(
      req.user.sub,
      dto.vocabularyId,
      dto.quality,
      dto.mode,
    );
  }

  @Patch('review/bulk')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('vocabulary.review')
  bulkReview(@Body() dto: BulkReviewVocabularyDto) {
    return this.vocabularyService.bulkReview(dto.ids, dto.status);
  }

  /** Học viên sửa nghĩa / ví dụ của từ cá nhân (từ lưu nhanh) */
  @Patch('personal/:id')
  @UseGuards(JwtAuthGuard)
  updatePersonal(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePersonalVocabDto,
    @Req() req: any,
  ) {
    return this.vocabularyService.updatePersonalVocab(id, dto, req.user.sub);
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.vocabularyService.findOneVocab(
      id,
      req.user?.sub,
      req.user?.permissions ?? [],
    );
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('vocabulary.manage')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVocabularyDto,
  ) {
    return this.vocabularyService.updateVocab(id, dto);
  }

  @Patch(':id/review')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('vocabulary.review')
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewVocabularyDto,
  ) {
    return this.vocabularyService.reviewVocab(id, dto.status);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('vocabulary.manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.vocabularyService.removeVocab(id);
  }

  private assertInternal(secret: string) {
    if (secret !== (process.env.INTERNAL_SECRET ?? 'change-me-in-env')) {
      throw new UnauthorizedException('Invalid internal secret');
    }
  }
}
