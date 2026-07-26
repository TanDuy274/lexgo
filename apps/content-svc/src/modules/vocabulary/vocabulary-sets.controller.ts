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
import { UvocabularyService } from './vocabulary.service';
import { CreateVocabSetDto } from './dto/create-vocab-set.dto';
import { UpdateVocabSetDto } from './dto/update-vocab-set.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

@Controller('vocabulary-sets')
@UseGuards(JwtAuthGuard)
export class VocabularySetsController {
  constructor(private readonly vocabularyService: UvocabularyService) {}

  @Post()
  create(@Body() dto: CreateVocabSetDto, @Req() req: any) {
    return this.vocabularyService.createSet(dto, req.user.sub);
  }

  @Get()
  findAll(
    @Query('creatorMode') creatorMode?: 'me' | 'all',
    @Req() req?: any,
  ) {
    const userId = req.user?.sub;
    return this.vocabularyService.findAllSets(userId, creatorMode);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    const userId = req.user?.sub;
    const roles: string[] = req.user?.roles ?? [];
    return this.vocabularyService.findOneSet(id, userId, roles);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVocabSetDto,
    @Req() req: any,
  ) {
    const userId = req.user.sub;
    const roles: string[] = req.user.roles ?? [];
    return this.vocabularyService.updateSet(id, dto, userId, roles);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    const userId = req.user.sub;
    const roles: string[] = req.user.roles ?? [];
    return this.vocabularyService.removeSet(id, userId, roles);
  }

  @Post(':id/words')
  addWords(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('vocabularyIds') vocabIds: string[],
    @Req() req: any,
  ) {
    const userId = req.user.sub;
    const roles: string[] = req.user.roles ?? [];
    return this.vocabularyService.addWordsToSet(id, vocabIds, userId, roles);
  }

  @Delete(':id/words/:vid')
  removeWord(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('vid', ParseUUIDPipe) vocabId: string,
    @Req() req: any,
  ) {
    const userId = req.user.sub;
    const roles: string[] = req.user.roles ?? [];
    return this.vocabularyService.removeWordFromSet(id, vocabId, userId, roles);
  }
}
