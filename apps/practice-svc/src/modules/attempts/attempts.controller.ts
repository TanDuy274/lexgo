import {
  Controller,
  Post,
  Body,
  UseGuards,
  Req,
  Get,
  Param,
  Query,
  ParseUUIDPipe,
} from '@nestjs/common';
import { UattemptsService } from './attempts.service';
import { SubmitAttemptDto } from './dto/submit-attempt.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { InternalSecretGuard } from '../../common/guards/internal-secret.guard';
import { LearnerOnlyGuard } from '../../common/guards/learner-only.guard';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Controller('attempts')
export class UattemptsController {
  constructor(private readonly uattemptsService: UattemptsService) {}

  @UseGuards(JwtAuthGuard, LearnerOnlyGuard)
  @Post('submit')
  async submit(@Body() dto: SubmitAttemptDto, @Req() req: any) {
    console.log('Received submit payload:', JSON.stringify(dto, null, 2));
    const userId = req.user.sub;
    return this.uattemptsService.submitAttempt(dto, userId);
  }
  @UseGuards(JwtAuthGuard)
  @Get()
  async getAttempts(@Req() req: any) {
    const userId = req.user.sub;
    return this.uattemptsService.getUserAttempts(userId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('timeline')
  async getTimeline(@Req() req: any) {
    const userId = req.user.sub;
    return this.uattemptsService.getLearningJourneyTimeline(userId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('analytics/dashboard')
  async getDashboardAnalytics(
    @Req() req: any, 
    @Query('timeframe') timeframe?: string,
    @Query('from') from?: string,
    @Query('to') to?: string
  ) {
    const userId = req.user.sub;
    return this.uattemptsService.getDashboardAnalytics(userId, timeframe, from, to);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id')
  async getAttempt(@Param('id') attemptId: string, @Req() req: any) {
    const userId = req.user.sub;
    return this.uattemptsService.getAttemptDetails(attemptId, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('vocab/save')
  async saveVocab(@Body() dto: { vocabId: string }, @Req() req: any) {
    const userId = req.user.sub;
    return this.uattemptsService.saveVocab(userId, dto.vocabId);
  }

  // Internal API cho service khác — route lọt qua gateway nên bắt buộc x-internal-secret
  @UseGuards(InternalSecretGuard)
  @Get('internal/user/:userId/analytics')
  async getUserAnalytics(@Param('userId') userId: string) {
    return this.uattemptsService.getUserAnalytics(userId);
  }

  // content-svc mở bộ từ vựng của đề đo: ?testIds=a,b,c → { completed: [đề đã nộp ít nhất 1 lượt] }.
  // id không phải UUID thì bỏ qua (Postgres báo lỗi kiểu uuid nếu lọt vào câu truy vấn).
  @UseGuards(InternalSecretGuard)
  @Get('internal/user/:userId/completed-tests')
  async getCompletedTests(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Query('testIds') testIds?: string,
  ) {
    const ids = (testIds ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => UUID_RE.test(s));
    return this.uattemptsService.getCompletedTestIds(userId, ids);
  }
}
