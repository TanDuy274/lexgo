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
import { TestsService } from './tests.service';
import { CreateTestDto } from './dto/create-test.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import { UpdateTestStatusDto } from './dto/update-status.dto';
import { ReleaseTestDto } from './dto/release-test.dto';
import { AddQuestionsDto } from './dto/add-questions.dto';
import { ReorderQuestionsDto } from './dto/reorder-questions.dto';
import { TestFilterDto } from './dto/test-filter.dto';
import { GenerateTargetedDto } from './dto/generate-targeted.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';

@Controller('tests')
export class TestsController {
  constructor(private readonly testsService: TestsService) {}

  /**
   * POST /tests
   * Tạo đề thi mới ở trạng thái draft.
   * Quyền: admin, content_manager
   */
  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.manage')
  create(@Body() dto: CreateTestDto, @Req() req: any) {
    return this.testsService.create(dto, req.user.sub);
  }

  /**
   * GET /tests
   * Lấy danh sách đề thi (phân trang, filter).
   * - Student: chỉ thấy status=published
   * - Admin/Content Manager: thấy tất cả, có thể filter theo status
   */
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  findAll(@Query() filter: TestFilterDto, @Req() req: any) {
    const perms: string[] = req.user?.permissions ?? [];
    return this.testsService.findAll(filter, perms);
  }

  /**
   * GET /tests/practice-coverage
   * Độ phủ kho luyện (câu `pool = practice`) theo chủ đề ngữ pháp và Part, tách theo độ khó —
   * trang "Kho luyện tập" của admin dùng để sinh bù câu bằng AI. Khai báo trước `:id`.
   * Quyền: admin, content_manager
   */
  @Get('practice-coverage')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.manage')
  practiceCoverage() {
    return this.testsService.practiceCoverage();
  }

  /**
   * GET /tests/listening-practice-options
   * Các cách luyện Listening theo từng Part (dạng câu, hội thoại nhiều người nói) kèm số câu có sẵn trong kho luyện —
   * trang Luyện tập Listening của học viên. Khai báo trước `:id`.
   */
  @Get('listening-practice-options')
  @UseGuards(JwtAuthGuard)
  listeningPracticeOptions() {
    return this.testsService.listeningPracticeOptions();
  }

  /**
   * GET /tests/exam-coverage
   * Độ phủ kho đề theo khung Full test: còn ráp được bao nhiêu đề đo không trùng câu với đề đo đã có,
   * thiếu gì theo từng Part (trang "Kho đề thi"). Khai báo trước `:id`.
   * Quyền: admin, content_manager
   */
  @Get('exam-coverage')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.manage')
  examCoverage() {
    return this.testsService.examCoverage();
  }

  /**
   * GET /tests/:id
   * Xem chi tiết đề thi kèm câu hỏi (theo order_no).
   * - Student: không thấy isCorrect, không thấy draft/archived
   * - Admin/CM: thấy đầy đủ kể cả isCorrect
   */
  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    const perms: string[] = req.user?.permissions ?? [];
    return this.testsService.findOne(id, perms);
  }

  /**
   * PATCH /tests/:id
   * Cập nhật metadata đề thi (title, type, durationMinutes, examId).
   * Quyền: admin, content_manager
   */
  @Patch(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTestDto) {
    return this.testsService.update(id, dto);
  }

  /**
   * PATCH /tests/:id/status
   * Chuyển trạng thái: draft → published, published → archived.
   * - Không thể đưa published → draft.
   * - archived là trạng thái cuối cùng.
   * Quyền: admin, content_manager
   */
  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.publish')
  changeStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTestStatusDto,
    @Req() req: any,
  ) {
    const perms: string[] = req.user?.permissions ?? [];
    return this.testsService.changeStatus(id, dto.status, perms);
  }

  /**
   * POST /tests/:id/release
   * Công bố đề đo đã lưu trữ: câu không còn trong đề đo nào khác chuyển sang kho luyện; tùy chọn tạo lại thành
   * đề luyện theo Part (`recreate: parts`) hoặc Mini Nghe / Đọc (`recreate: skills`), ở trạng thái nháp.
   * Quyền: admin, content_manager
   */
  @Post(':id/release')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.publish')
  release(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReleaseTestDto,
    @Req() req: any,
  ) {
    return this.testsService.release(id, req.user.sub, dto.recreate);
  }

  /**
   * POST /tests/:id/duplicate
   * Nhân bản đề thành bản nháp mới (dùng khi cần sửa đề đã publish).
   * Quyền: admin, content_manager
   */
  @Post(':id/duplicate')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.manage')
  duplicate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('title') title: string | undefined,
    @Req() req: any,
  ) {
    return this.testsService.duplicate(id, req.user.sub, title);
  }

  /**
   * POST /tests/:id/autofill
   * Tự lấp các ô trống của khung bằng câu đã duyệt, ít được dùng nhất.
   * Quyền: admin, content_manager
   */
  @Post(':id/autofill')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.manage')
  autofill(@Param('id', ParseUUIDPipe) id: string) {
    return this.testsService.autofill(id);
  }

  /**
   * GET /tests/:id/builder
   * Trình tạo đề: tiến độ theo khung, các mục đã có, lỗi chặn và cảnh báo.
   * Quyền: admin, content_manager
   */
  @Get(':id/builder')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.manage')
  builder(@Param('id', ParseUUIDPipe) id: string) {
    return this.testsService.builder(id);
  }

  /**
   * POST /tests/:id/questions/remove
   * Gỡ nhiều câu khỏi đề nháp (vd. cả một nhóm câu).
   * Quyền: admin, content_manager
   */
  @Post(':id/questions/remove')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.manage')
  removeQuestions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddQuestionsDto,
  ) {
    return this.testsService.removeQuestions(id, dto.questionIds);
  }

  /**
   * GET /tests/:id/publish-check
   * Danh sách lỗi chặn publish (rỗng = publish được).
   * Quyền: admin, content_manager
   */
  @Get(':id/publish-check')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.manage')
  publishCheck(@Param('id', ParseUUIDPipe) id: string) {
    return this.testsService.publishCheck(id);
  }

  /**
   * DELETE /tests/:id
   * Soft delete đề thi.
   * Quyền: admin
   */
  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.testsService.remove(id);
  }

  /**
   * POST /tests/generate-targeted
   * Tạo đề thi luyện tập mục tiêu cho user (vd: yếu grammar cụ thể).
   */
  @Post('generate-targeted')
  @UseGuards(JwtAuthGuard)
  generateTargeted(@Body() dto: GenerateTargetedDto, @Req() req: any) {
    return this.testsService.generateTargeted(dto, req.user.sub);
  }

  // ─────────────────────────────────────────────
  // Quản lý câu hỏi trong đề thi
  // ─────────────────────────────────────────────

  /**
   * POST /tests/:id/questions
   * Thêm câu hỏi vào đề thi. order_no tự động gán tiếp theo.
   * Idempotent: bỏ qua nếu câu hỏi đã có trong đề.
   * Quyền: admin, content_manager
   */
  @Post(':id/questions')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.manage')
  addQuestions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddQuestionsDto,
  ) {
    return this.testsService.addQuestions(id, dto.questionIds);
  }

  /**
   * POST /tests/generate-from-questions
   * Tạo bài thi từ danh sách câu hỏi AI sinh ra.
   */
  @Post('generate-from-questions')
  @UseGuards(JwtAuthGuard)
  generateFromQuestions(
    @Body('questionIds') questionIds: string[],
    @Req() req: any,
  ) {
    return this.testsService.generateFromQuestions(questionIds, req.user.sub);
  }

  /**
   * PATCH /tests/:id/questions/reorder
   * Sắp xếp lại thứ tự câu hỏi (hỗ trợ drag-and-drop ở admin UI).
   * Truyền toàn bộ danh sách câu hỏi với orderNo mong muốn.
   * Quyền: admin, content_manager
   */
  @Patch(':id/questions/reorder')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.manage')
  reorderQuestions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReorderQuestionsDto,
  ) {
    return this.testsService.reorderQuestions(id, dto);
  }

  /**
   * DELETE /tests/:id/questions/:questionId
   * Gỡ câu hỏi khỏi đề thi.
   * Quyền: admin, content_manager
   */
  @Delete(':id/questions/:questionId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('test.manage')
  removeQuestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
  ) {
    return this.testsService.removeQuestion(id, questionId);
  }
}
