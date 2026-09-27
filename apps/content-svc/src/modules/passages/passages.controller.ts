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
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';


@Controller('passages')
export class PassagesController {
  constructor(private readonly passagesService: PassagesService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  create(@Body() dto: CreatePassageDto) {
    return this.passagesService.create(dto);
  }

  // Trả kèm đáp án đúng (isCorrect) nên chỉ dành cho người soạn nội dung; học viên lấy câu qua /tests/:id
  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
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
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.passagesService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePassageDto,
  ) {
    return this.passagesService.update(id, dto);
  }

  @Patch(':id/review')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewQuestionDto,
    @Req() req: any,
  ) {
    return this.passagesService.review(id, dto, req.user.sub);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.passagesService.remove(id);
  }
}
