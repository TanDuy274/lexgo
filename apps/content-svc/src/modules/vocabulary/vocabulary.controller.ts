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

@Controller('vocabulary')
export class VocabularyController {
  constructor(private readonly vocabularyService: VocabularyService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  create(@Body() dto: CreateVocabularyDto) {
    return this.vocabularyService.createVocab(dto);
  }

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  findAll(@Query() filter: VocabularyFilterDto, @Req() req: any) {
    const roles: string[] = req.user?.roles ?? [];
    return this.vocabularyService.findAllVocab(filter, roles);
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

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.vocabularyService.removeVocab(id);
  }
}
