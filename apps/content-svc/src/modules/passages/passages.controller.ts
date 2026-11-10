import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { PassagesService } from './passages.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';

@Controller('passages')
export class PassagesController {
  constructor(private readonly passagesService: PassagesService) {}

  // Trả kèm đáp án đúng (isCorrect) nên chỉ dành cho người soạn nội dung; học viên lấy câu qua /tests/:id
  @Get(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('question.manage')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.passagesService.findOne(id);
  }
}
