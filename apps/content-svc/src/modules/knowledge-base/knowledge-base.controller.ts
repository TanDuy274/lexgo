import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { KnowledgeBaseService } from './knowledge-base.service';
import { InternalOrStaffGuard } from '../../common/guards/internal-or-staff.guard';
import { CreateKnowledgeBaseDto } from './dto/create-knowledge-base.dto';
import {
  KbSearchDto,
  KbSearchTextDto,
  UpdateKnowledgeBaseDto,
} from './dto/update-knowledge-base.dto';

type Req = { user?: { sub?: string } };

/** Kho tri thức RAG. Chỉ gọi nội bộ (x-internal-secret) hoặc admin / content manager. */
@Controller('internal/knowledge-base')
@UseGuards(InternalOrStaffGuard)
export class KnowledgeBaseController {
  constructor(private readonly kb: KnowledgeBaseService) {}

  /** GET ?kind=&part=&topic=&status=&q= */
  @Get()
  findAll(
    @Query('kind') kind?: string,
    @Query('part') part?: string,
    @Query('topic') topic?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    return this.kb.findAll({
      kind,
      part: part ? Number(part) : undefined,
      topic,
      status,
      q,
    });
  }

  /** Độ phủ theo chủ đề ngữ pháp / dạng câu / Part + model embedding đang dùng */
  @Get('coverage')
  coverage() {
    return this.kb.coverage();
  }

  /** Tìm theo vector (ai-svc gọi khi giải thích câu hỏi / AI Coach) */
  @Post('search')
  @HttpCode(200)
  search(@Body() dto: KbSearchDto) {
    const { vector, ...filters } = dto;
    return this.kb.search(vector, filters);
  }

  /** Thử truy vấn bằng câu chữ (panel admin), trả kèm khoảng cách */
  @Post('search-text')
  @HttpCode(200)
  searchText(@Body() dto: KbSearchTextDto) {
    const { query, ...filters } = dto;
    return this.kb.searchText(query, filters);
  }

  /** Tạo lại vector cho cả kho (sau khi đổi model embedding) */
  @Post('reembed')
  @HttpCode(200)
  reembed(@Query('missing') missing?: string) {
    return this.kb.reembedAll(missing === 'true');
  }

  /** Tạo hoặc cập nhật theo slug (script seed chạy lại không tạo trùng) */
  @Put('by-slug/:slug')
  upsertBySlug(
    @Param('slug') slug: string,
    @Body() dto: CreateKnowledgeBaseDto,
  ) {
    return this.kb.upsertBySlug({ ...dto, slug });
  }

  @Post()
  create(@Body() dto: CreateKnowledgeBaseDto, @Req() req: Req) {
    return this.kb.create(dto, req.user?.sub);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.kb.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateKnowledgeBaseDto,
    @Req() req: Req,
  ) {
    return this.kb.update(id, dto, req.user?.sub);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.kb.remove(id);
  }
}
