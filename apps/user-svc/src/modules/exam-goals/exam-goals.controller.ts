import { Controller, Post, Body, Get, Param, Headers } from '@nestjs/common';
import { UexamUgoalsService } from './exam-goals.service';
import { CreateExamGoalDto } from './dto/create-exam-goal.dto';

@Controller('exam-goals')
export class UexamUgoalsController {
  constructor(private readonly uexamUgoalsService: UexamUgoalsService) {}

  @Post()
  async createOrUpdateGoal(
    @Headers('x-user-id') userId: string,
    @Body() createDto: CreateExamGoalDto,
  ) {
    if (!userId) {
      throw new Error('User ID is missing');
    }
    return this.uexamUgoalsService.upsertGoal(userId, createDto);
  }

  @Get(':examId')
  async getGoal(
    @Headers('x-user-id') userId: string,
    @Param('examId') examId: string,
  ) {
    if (!userId) {
      throw new Error('User ID is missing');
    }
    return this.uexamUgoalsService.getGoal(userId, parseInt(examId, 10));
  }
}
