import {
  Controller,
  Post,
  Body,
  InternalServerErrorException,
  Get,
  Headers,
} from '@nestjs/common';
import { LearningPathsService } from './learning-paths.service';

@Controller('learning-paths')
export class LearningPathsController {
  constructor(private readonly learningPathsService: LearningPathsService) {}

  @Post('internal')
  async createLearningPathInternal(@Body() payload: any) {
    try {
      return await this.learningPathsService.createPathFromJson(payload);
    } catch (err) {
      console.error('Failed to create learning path:', err);
      throw new InternalServerErrorException(
        'Error saving learning path from AI',
      );
    }
  }

  @Get('current')
  async getCurrentLearningPath(@Headers('x-user-id') userId: string) {
    console.log('GET /current called with x-user-id:', userId);
    if (!userId) {
      return null;
    }
    const path = await this.learningPathsService.getCurrentPath(userId);
    console.log('Path found:', path?.id);
    return path;
  }
}
