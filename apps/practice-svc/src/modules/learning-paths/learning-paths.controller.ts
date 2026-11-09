import {
  Controller,
  Post,
  Patch,
  Body,
  InternalServerErrorException,
  HttpException,
  HttpCode,
  Get,
  Headers,
  Param,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { LearningPathsService } from './learning-paths.service';
import type {
  DictationProgressPayload,
  ProgressPayload,
} from './learning-paths.service';
import { InternalSecretGuard } from '../../common/guards/internal-secret.guard';

@Controller('learning-paths')
export class LearningPathsController {
  constructor(private readonly learningPathsService: LearningPathsService) {}

  /** C3: ai-svc lưu lộ trình mới (mặc định thay lộ trình active cũ). */
  @Post('internal')
  @UseGuards(InternalSecretGuard)
  async createLearningPathInternal(@Body() payload: any) {
    try {
      return await this.learningPathsService.createPathFromJson(payload);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      console.error('Failed to create learning path:', err);
      throw new InternalServerErrorException(
        'Error saving learning path from AI',
      );
    }
  }

  /** C4: analytics-svc báo mastery sau mỗi attempt đã commit. */
  @Post('internal/progress')
  @HttpCode(200)
  @UseGuards(InternalSecretGuard)
  recordProgress(@Body() payload: ProgressPayload) {
    return this.learningPathsService.recordProgress(payload);
  }

  /** C4b: content-svc báo tiến độ nghe chép sau mỗi câu (task `dictation`). */
  @Post('internal/dictation-progress')
  @HttpCode(200)
  @UseGuards(InternalSecretGuard)
  recordDictationProgress(@Body() payload: DictationProgressPayload) {
    return this.learningPathsService.recordDictationProgress(payload);
  }

  /** C8: lộ trình `active`, không có thì lộ trình `completed` gần nhất. */
  @Get('current')
  async getCurrentLearningPath(@Headers('x-user-id') userId: string) {
    if (!userId) {
      return null;
    }
    return this.learningPathsService.getPathForLearner(userId);
  }

  /** C7: người học tự đánh dấu task không đo được bằng bài làm (ôn từ vựng, bài học). */
  @Patch('tasks/:taskId/complete')
  completeTask(
    @Headers('x-user-id') userId: string,
    @Param('taskId') taskId: string,
  ) {
    if (!userId) {
      throw new UnauthorizedException('Thiếu thông tin người dùng');
    }
    return this.learningPathsService.completeTaskManually(userId, taskId);
  }

  @Post('generate-review')
  async generateReviewTest(
    @Headers('x-user-id') userId: string,
    @Body()
    payload: { topicId?: number; partId?: number; type: 'grammar' | 'part' },
  ) {
    if (!userId) {
      throw new InternalServerErrorException('Missing user id');
    }
    try {
      return await this.learningPathsService.generateReviewTest(
        userId,
        payload,
      );
    } catch (err) {
      console.error('Failed to generate review test:', err);
      throw new InternalServerErrorException('Error generating review test');
    }
  }
}
