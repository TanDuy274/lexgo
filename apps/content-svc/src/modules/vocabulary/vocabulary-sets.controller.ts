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
import { CreateVocabSetDto } from './dto/create-vocab-set.dto';
import { UpdateVocabSetDto } from './dto/update-vocab-set.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';

import { QuickSaveVocabDto } from './dto/quick-save-vocab.dto';
import { SetWordsDto } from './dto/set-words.dto';

@Controller('vocabulary-sets')
export class VocabularySetsController {
  constructor(private readonly vocabularyService: VocabularyService) {}

  @Post('quick-save')
  @UseGuards(JwtAuthGuard)
  quickSave(@Body() dto: QuickSaveVocabDto, @Req() req: any) {
    return this.vocabularyService.quickSaveVocabulary(dto, req.user.sub);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  create(@Body() dto: CreateVocabSetDto, @Req() req: any) {
    const perms: string[] = req.user?.permissions ?? [];
    return this.vocabularyService.createSet(dto, req.user.sub, perms);
  }

  /** creatorMode: me = bộ của tôi · system = chỉ bộ hệ thống (trang admin) · bỏ trống = hệ thống + của tôi */
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  findAll(
    @Req() req: any,
    @Query('creatorMode') creatorMode?: 'me' | 'all' | 'system',
    @Query('sourceTestId') sourceTestId?: string,
  ) {
    return this.vocabularyService.findAllSets(
      req.user?.sub,
      creatorMode,
      req.user?.permissions ?? [],
      sourceTestId && /^[0-9a-f-]{36}$/i.test(sourceTestId)
        ? sourceTestId
        : undefined,
    );
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    const userId = req.user?.sub;
    const perms: string[] = req.user?.permissions ?? [];
    return this.vocabularyService.findOneSet(id, userId, perms);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVocabSetDto,
    @Req() req: any,
  ) {
    const userId = req.user.sub;
    const perms: string[] = req.user.permissions ?? [];
    return this.vocabularyService.updateSet(id, dto, userId, perms);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    const userId = req.user.sub;
    const perms: string[] = req.user.permissions ?? [];
    return this.vocabularyService.removeSet(id, userId, perms);
  }

  @Post(':id/words')
  @UseGuards(JwtAuthGuard)
  addWords(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetWordsDto,
    @Req() req: any,
  ) {
    const userId = req.user.sub;
    const perms: string[] = req.user.permissions ?? [];
    return this.vocabularyService.addWordsToSet(
      id,
      dto.vocabularyIds,
      userId,
      perms,
    );
  }

  /** Duyệt mọi từ đang chờ duyệt trong bộ (cùng quyền duyệt hàng loạt) */
  @Post(':id/approve-pending')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('vocabulary.review')
  approvePending(@Param('id', ParseUUIDPipe) id: string) {
    return this.vocabularyService.approvePendingInSet(id);
  }

  @Delete(':id/words/:vid')
  @UseGuards(JwtAuthGuard)
  removeWord(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('vid', ParseUUIDPipe) vocabId: string,
    @Req() req: any,
  ) {
    const userId = req.user.sub;
    const perms: string[] = req.user.permissions ?? [];
    return this.vocabularyService.removeWordFromSet(id, vocabId, userId, perms);
  }
}
