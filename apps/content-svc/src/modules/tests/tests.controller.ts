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
import { UtestsService } from './tests.service';
import { CreateTestDto } from './dto/create-test.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import { UpdateTestStatusDto } from './dto/update-status.dto';
import { TestFilterDto } from './dto/test-filter.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('tests')
export class UtestsController {
  constructor(private readonly testsService: UtestsService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  create(@Body() dto: CreateTestDto, @Req() req: any) {
    return this.testsService.create(dto, req.user.sub);
  }

  @Get()
  findAll(@Query() filter: TestFilterDto, @Req() req: any) {
    const roles: string[] = req.user?.roles ?? [];
    return this.testsService.findAll(filter, roles);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    const roles: string[] = req.user?.roles ?? [];
    return this.testsService.findOne(id, roles);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTestDto,
  ) {
    return this.testsService.update(id, dto);
  }

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  changeStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTestStatusDto,
  ) {
    return this.testsService.changeStatus(id, dto.status);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.testsService.remove(id);
  }

  @Post(':id/questions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  addQuestions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('questionIds') questionIds: string[],
  ) {
    return this.testsService.addQuestions(id, questionIds);
  }

  @Delete(':id/questions/:qid')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  removeQuestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('qid', ParseUUIDPipe) questionId: string,
  ) {
    return this.testsService.removeQuestion(id, questionId);
  }
}
