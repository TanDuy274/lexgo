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
} from '@nestjs/common';
import { PassagesService } from './passages.service';
import { CreatePassageDto } from './dto/create-passage.dto';
import { UpdatePassageDto } from './dto/update-passage.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';


@Controller('passages')
@UseGuards(JwtAuthGuard)
export class PassagesController {
  constructor(private readonly passagesService: PassagesService) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles('admin', 'content_manager')
  create(@Body() dto: CreatePassageDto) {
    return this.passagesService.create(dto);
  }

  @Get()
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
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.passagesService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles('admin', 'content_manager')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePassageDto,
  ) {
    return this.passagesService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles('admin', 'content_manager')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.passagesService.remove(id);
  }
}
