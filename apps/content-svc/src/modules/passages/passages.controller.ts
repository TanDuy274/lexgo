import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  ParseUUIDPipe,
  UseGuards,
  Req,
} from '@nestjs/common';
import { PassagesService } from './passages.service';
import { CreatePassageDto } from './dto/create-passage.dto';
import { UpdatePassageDto } from './dto/update-passage.dto';
import { ReviewQuestionDto } from '../questions/dto/review-question.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';


@Controller('passages')
export class PassagesController {
  constructor(private readonly passagesService: PassagesService) {}

  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('question.manage')
  create(@Body() dto: CreatePassageDto) {
    return this.passagesService.create(dto);
  }

  // Trả kèm đáp án đúng (isCorrect) nên chỉ dành cho người soạn nội dung; học viên lấy câu qua /tests/:id
  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('question.manage')
  findAll(
    @Query('partId') partId?: string,
    @Query('typeId') typeId?: string,
    @Query() pagination?: PaginationDto,
  ) {
    return this.passagesService.findAll(
      partId ? +partId : undefined,
      typeId ? +typeId : undefined,
      pagination,
    );
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('question.manage')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.passagesService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('question.manage')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePassageDto,
  ) {
    return this.passagesService.update(id, dto);
  }

  @Patch(':id/review')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('question.review')
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewQuestionDto,
    @Req() req: any,
  ) {
    return this.passagesService.review(id, dto, req.user.sub);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('question.manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.passagesService.remove(id);
  }
}
