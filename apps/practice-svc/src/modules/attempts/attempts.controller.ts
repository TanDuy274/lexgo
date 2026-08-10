import {
  Controller,
  Post,
  Body,
  UseGuards,
  Req,
  Get,
  Param,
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
  @Get(':id')
  async getAttempt(@Param('id') attemptId: string, @Req() req: any) {
    const userId = req.user.sub;
    return this.uattemptsService.getAttemptDetails(attemptId, userId);
  }
}
