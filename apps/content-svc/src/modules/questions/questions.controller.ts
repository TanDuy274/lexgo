import {
  HttpCode,
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Put,
  Param,
  Body,
  Query,
  Req,
  Headers,
  ParseUUIDPipe,
  UseGuards,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { QuestionsService } from './questions.service';
import { CreateQuestionDto } from './dto/create-question.dto';
import { UpdateQuestionDto } from './dto/update-question.dto';
import { QuestionFilterDto } from './dto/question-filter.dto';
import { ReviewQuestionDto } from './dto/review-question.dto';
import { BatchCreateQuestionDto } from './dto/batch-create-question.dto';
import { ApplyLabelsDto } from './dto/apply-labels.dto';
import {
  SetEmbeddingsDto,
  SimilarQuestionsDto,
} from './dto/question-embedding.dto';
import { SaveGroupDto } from './dto/save-group.dto';
import { CheckDraftDto } from './dto/check-draft.dto';
import { ChangePoolDto } from './dto/change-pool.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('questions')
export class QuestionsController {
  constructor(private readonly questionsService: QuestionsService) {}

  /** POST /api/questions — Tạo câu hỏi mới (admin, content_manager) */
  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  create(@Body() dto: CreateQuestionDto, @Req() req: any) {
    return this.questionsService.create(dto, req.user.sub);
  }

  /**
   * POST /api/questions/batch — Batch insert câu hỏi từ AI service (internal call).
   * Xác thực bằng X-Internal-Secret header thay vì JWT (ai_svc không có user context).
   */
  @Post('batch')
  batchCreate(
    @Body() dto: BatchCreateQuestionDto,
    @Headers('x-internal-secret') secret: string,
  ) {
    const expected = process.env.INTERNAL_SECRET ?? 'change-me-in-env';
    if (secret !== expected) {
      throw new UnauthorizedException('Invalid internal secret');
    }
    return this.questionsService.batchCreate(dto);
  }

  /**
   * GET /api/questions/stats — Độ phủ nhãn, số chờ duyệt, thiếu giải thích (admin, content_manager).
   * Nhận cùng bộ lọc với GET /questions: số câu / nhóm từng Part đếm theo bộ lọc (tab Part của Ngân hàng).
   */
  @Get('stats')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  stats(@Query() filter: QuestionFilterDto) {
    return this.questionsService.stats(filter);
  }

  /**
   * GET /api/questions/internal/for-tagging?ids=a,b&limit=200&withExplanation=1 — câu cần gắn nhãn (ai-svc).
   * Không có ids thì trả các câu đang thiếu nhãn; `missingFormat=P1`: các câu Part đó chưa có dạng câu riêng của Part.
   */
  @Get('internal/for-tagging')
  findForTagging(
    @Headers('x-internal-secret') secret: string,
    @Query('ids') ids?: string,
    @Query('limit') limit?: string,
    @Query('withExplanation') withExplanation?: string,
    @Query('missingFormat') missingFormat?: string,
  ) {
    this.assertInternal(secret);
    return this.questionsService.findForTagging({
      ids: ids ? ids.split(',').filter(Boolean) : undefined,
      limit: limit ? Number(limit) : undefined,
      withExplanation: withExplanation === '1',
      missingFormat: missingFormat || undefined,
    });
  }

  /** PATCH /api/questions/internal/:id/labels — ghi nhãn đã được người duyệt chấp nhận (ai-svc) */
  @Patch('internal/:id/labels')
  applyLabels(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApplyLabelsDto,
    @Headers('x-internal-secret') secret: string,
  ) {
    this.assertInternal(secret);
    return this.questionsService.applyLabels(id, dto);
  }

  /** POST /api/questions/internal/similar — câu giống nhất theo embedding (ai-svc kiểm trùng) */
  @Post('internal/similar')
  similar(
    @Body() dto: SimilarQuestionsDto,
    @Headers('x-internal-secret') secret: string,
  ) {
    this.assertInternal(secret);
    return this.questionsService.similar(dto);
  }

  /** GET /api/questions/internal/without-embedding — câu chưa có embedding (ai-svc backfill) */
  @Get('internal/without-embedding')
  withoutEmbedding(
    @Query('limit') limit: string | undefined,
    @Headers('x-internal-secret') secret: string,
  ) {
    this.assertInternal(secret);
    return this.questionsService.withoutEmbedding(Number(limit) || 100);
  }

  /** PATCH /api/questions/internal/embeddings — ghi embedding (ai-svc backfill) */
  @Patch('internal/embeddings')
  setEmbeddings(
    @Body() dto: SetEmbeddingsDto,
    @Headers('x-internal-secret') secret: string,
  ) {
    this.assertInternal(secret);
    return this.questionsService.setEmbeddings(dto);
  }

  private assertInternal(secret: string) {
    const expected = process.env.INTERNAL_SECRET ?? 'change-me-in-env';
    if (secret !== expected)
      throw new UnauthorizedException('Invalid internal secret');
  }

  /** GET /api/questions/groups — Ngân hàng Part 3/4/6/7: nhóm câu theo đoạn văn/bài nghe (admin, content_manager) */
  @Get('groups')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  findGroups(@Query() filter: QuestionFilterDto) {
    return this.questionsService.findGroups(filter);
  }

  /** GET /api/questions/groups/:passageId — một nhóm câu cho trình soạn */
  @Get('groups/:passageId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  getGroup(@Param('passageId', ParseUUIDPipe) passageId: string) {
    return this.questionsService.getGroup(passageId);
  }

  /** POST /api/questions/groups — tạo nhóm câu (đoạn văn / bài nghe + câu con) trong một lần */
  @Post('groups')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  createGroup(@Body() dto: SaveGroupDto, @Req() req: any) {
    return this.questionsService.saveGroup(null, dto, req.user.sub);
  }

  /** PUT /api/questions/groups/:passageId — lưu lại cả nhóm câu */
  @Put('groups/:passageId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  saveGroup(
    @Param('passageId', ParseUUIDPipe) passageId: string,
    @Body() dto: SaveGroupDto,
    @Req() req: any,
  ) {
    return this.questionsService.saveGroup(passageId, dto, req.user.sub);
  }

  /** POST /api/questions/check — kiểm bản nháp trong trình soạn (không lưu) */
  /**
   * POST /questions/answer-key { ids } → { [id]: nhãn đáp án đúng }. API đề thi không gửi đáp án cho học
   * viên; trang làm bài chỉ gọi khi cần hiện đáp án (luyện: sau khi chọn; xem lại: sau khi nộp).
   */
  @Post('answer-key')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  answerKey(@Body() body: { ids?: string[] }) {
    return this.questionsService.answerKey(body?.ids ?? []);
  }

  @Post('check')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  check(@Body() dto: CheckDraftDto) {
    return this.questionsService.check(dto);
  }

  /**
   * GET /api/questions — List với filter. Chỉ admin / content_manager, hoặc ai-svc gọi nội bộ (few-shot,
   * nhận bản public như trước). Học viên không cần: câu hỏi đến tay họ qua API đề thi. Mở công khai thì ai
   * cũng duyệt được cả kho đề đo, lấy id rồi hỏi /answer-key.
   */
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  findAll(
    @Query() filter: QuestionFilterDto,
    @Req() req: any,
    @Headers('x-internal-secret') secret?: string,
  ) {
    const roles: string[] = req.user?.roles ?? [];
    this.assertStaffOrInternal(roles, secret);
    return this.questionsService.findAll(filter, roles);
  }

  /** GET /api/questions/:id — Chi tiết câu hỏi (cùng quyền như danh sách) */
  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Headers('x-internal-secret') secret?: string,
  ) {
    const roles: string[] = req.user?.roles ?? [];
    this.assertStaffOrInternal(roles, secret);
    return this.questionsService.findOne(id, roles);
  }

  private assertStaffOrInternal(roles: string[], secret?: string) {
    if (roles.includes('admin') || roles.includes('content_manager')) return;
    if (secret) return this.assertInternal(secret);
    throw new ForbiddenException(
      'Chỉ quản trị viên / người soạn nội dung xem được ngân hàng câu hỏi',
    );
  }

  /**
   * PATCH /api/questions/pool — Chuyển câu (kèm cả nhóm) sang kho đề thi / kho luyện.
   * Khai báo trước `:id` để không bị ParseUUIDPipe của route đó bắt.
   */
  @Patch('pool')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  changePool(@Body() dto: ChangePoolDto) {
    return this.questionsService.changePool(dto.questionIds, dto.pool);
  }

  /** PATCH /api/questions/:id — Cập nhật (auto-versioning) */
  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateQuestionDto,
    @Req() req: any,
  ) {
    return this.questionsService.update(id, dto, req.user.sub);
  }

  /** DELETE /api/questions/:id — Soft delete */
  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.questionsService.remove(id);
  }

  /** PATCH /api/questions/:id/review — Admin duyệt/từ chối */
  @Patch(':id/review')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewQuestionDto,
    @Req() req: any,
  ) {
    return this.questionsService.review(id, dto, req.user.sub);
  }

  /** GET /api/questions/:id/revisions — Lịch sử phiên bản */
  @Get(':id/revisions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  getRevisions(@Param('id', ParseUUIDPipe) id: string) {
    return this.questionsService.findRevisions(id);
  }

  /**
   * POST /api/questions/:id/explain[?ai=1] — Giải thích câu hỏi (ai=1: giải thích AI có RAG + nguồn).
   * Bắt buộc đăng nhập như answer-key: lời giải nêu đáp án đúng, và ?ai=1 tốn quota LLM.
   */
  @Post(':id/explain')
  @UseGuards(JwtAuthGuard)
  explainQuestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('ai') ai?: string,
  ) {
    return this.questionsService.explainQuestion(id, ai === '1');
  }

  /**
   * POST /api/questions/:id/translate-choices — Bản dịch các phương án; chưa có thì AI dịch rồi lưu lại.
   * Bắt buộc đăng nhập vì tốn quota LLM (mỗi phương án chỉ dịch một lần).
   */
  @Post(':id/translate-choices')
  @UseGuards(JwtAuthGuard)
  translateChoices(@Param('id', ParseUUIDPipe) id: string) {
    return this.questionsService.translateChoices(id);
  }
}
