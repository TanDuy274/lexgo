import { Controller, Get, Post, Body, Param, Delete, HttpCode, Patch, UseGuards } from '@nestjs/common';
import { KnowledgeBaseService } from './knowledge-base.service';
import { InternalOrStaffGuard } from '../../common/guards/internal-or-staff.guard';

/** Kho tri thức RAG. Chỉ gọi nội bộ (x-internal-secret) hoặc admin / content manager. */
@Controller('internal/knowledge-base')
@UseGuards(InternalOrStaffGuard)
export class KnowledgeBaseController {
  constructor(private readonly knowledgeBaseService: KnowledgeBaseService) {}

  @Post()
  create(@Body() createDto: { title: string; content: string; embedding?: number[] }) {
    return this.knowledgeBaseService.create(createDto);
  }

  @Post('search')
  @HttpCode(200)
  search(@Body() searchDto: { vector: number[]; limit?: number }) {
    return this.knowledgeBaseService.search(searchDto.vector, searchDto.limit);
  }

  @Get()
  findAll() {
    return this.knowledgeBaseService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.knowledgeBaseService.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateDto: { title?: string; content?: string; embedding?: number[] }
  ) {
    return this.knowledgeBaseService.update(id, updateDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.knowledgeBaseService.remove(id);
  }
}
