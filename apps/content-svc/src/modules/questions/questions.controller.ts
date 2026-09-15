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
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import { QuestionsService } from './questions.service';
import { CreateQuestionDto } from './dto/create-question.dto';
import { UpdateQuestionDto } from './dto/update-question.dto';
import { QuestionFilterDto } from './dto/question-filter.dto';
import { ReviewQuestionDto } from './dto/review-question.dto';
import { BatchCreateQuestionDto } from './dto/batch-create-question.dto';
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

  /** GET /api/questions — List với filter (public, student thấy approved only) */
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  findAll(@Query() filter: QuestionFilterDto, @Req() req: any) {
    const roles: string[] = req.user?.roles ?? [];
    return this.questionsService.findAll(filter, roles);
  }

  /** GET /api/questions/:id — Chi tiết câu hỏi (isCorrect ẩn với student) */
  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    const roles: string[] = req.user?.roles ?? [];
    return this.questionsService.findOne(id, roles);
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

  /** POST /api/questions/:id/explain — Giải thích câu hỏi bằng AI */
  @Post(':id/explain')
  @UseGuards(OptionalJwtAuthGuard)
  explainQuestion(@Param('id', ParseUUIDPipe) id: string) {
    return this.questionsService.explainQuestion(id);
  }
}
