import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DictationService } from './dictation.service';
import { UpsertDictationTrackDto } from './dto/upsert-dictation-track.dto';
import { RecordDictationProgressDto } from './dto/record-dictation-progress.dto';
import { InternalOrStaffGuard } from '../../common/guards/internal-or-staff.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';

type AuthReq = { user?: { sub?: string } };

/** Nghe chép cho học viên (chỉ đọc, chỉ đề đã xuất bản — giống danh sách đề công khai) */
@Controller('dictation')
export class DictationController {
  constructor(private readonly dictation: DictationService) {}

  /** Đề × Part 1–4 có bài nghe chép (đăng nhập thì kèm tiến độ) */
  @Get('catalog')
  @UseGuards(OptionalJwtAuthGuard)
  catalog(@Req() req: AuthReq) {
    return this.dictation.catalog(req.user?.sub);
  }

  /** Các bài nghe chép (mốc câu, dịch, dạng sóng) của một Part trong đề (đăng nhập thì kèm tiến độ) */
  @Get('tests/:testId/parts/:partId')
  @UseGuards(OptionalJwtAuthGuard)
  session(
    @Param('testId', ParseUUIDPipe) testId: string,
    @Param('partId', ParseIntPipe) partId: number,
    @Req() req: AuthReq,
  ) {
    return this.dictation.session(testId, partId, req.user?.sub);
  }

  /** Học viên xong một câu */
  @Put('progress')
  @UseGuards(JwtAuthGuard)
  recordProgress(
    @Body() dto: RecordDictationProgressDto,
    @Req() req: { user: { sub: string } },
  ) {
    return this.dictation.recordProgress(req.user.sub, dto);
  }

  /** Làm lại từ đầu một Part của đề */
  @Delete('tests/:testId/parts/:partId/progress')
  @UseGuards(JwtAuthGuard)
  resetProgress(
    @Param('testId', ParseUUIDPipe) testId: string,
    @Param('partId', ParseIntPipe) partId: number,
    @Req() req: { user: { sub: string } },
  ) {
    return this.dictation.resetProgress(req.user.sub, testId, partId);
  }
}

/** Script dựng bài nghe chép (ai-svc `scripts/build_dictation.py`) đọc nguồn và ghi kết quả */
@Controller('internal/dictation')
@UseGuards(InternalOrStaffGuard)
export class DictationInternalController {
  constructor(private readonly dictation: DictationService) {}

  @Get('sources')
  sources() {
    return this.dictation.sources();
  }

  /** ai-svc lập lộ trình: danh mục đề × Part kèm tiến độ của một học viên, để chọn bài nghe chép chưa làm */
  @Get('catalog')
  catalogFor(@Query('userId', ParseUUIDPipe) userId: string) {
    return this.dictation.catalog(userId);
  }

  @Put('tracks')
  upsert(@Body() dto: UpsertDictationTrackDto) {
    return this.dictation.upsert(dto);
  }
}
