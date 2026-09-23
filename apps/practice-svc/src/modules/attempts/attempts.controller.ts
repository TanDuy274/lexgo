import {
  Controller,
  Post,
  Body,
  UseGuards,
  Req,
  Get,
  Param,
  Query,
} from '@nestjs/common';
import { UattemptsService } from './attempts.service';
import { SubmitAttemptDto } from './dto/submit-attempt.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

@Controller('attempts')
export class UattemptsController {
  constructor(private readonly uattemptsService: UattemptsService) {}

  @UseGuards(JwtAuthGuard)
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

  // Internal API for ai-svc, no JwtAuthGuard
  @Get('internal/user/:userId/analytics')
  async getUserAnalytics(@Param('userId') userId: string) {
    return this.uattemptsService.getUserAnalytics(userId);
  }
}
