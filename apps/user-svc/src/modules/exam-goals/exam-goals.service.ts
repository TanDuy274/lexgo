import { Injectable, Inject } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ClientProxy } from '@nestjs/microservices';
import { UserExamGoal } from './entities/user-exam-goal.entity';
import { CreateExamGoalDto } from './dto/create-exam-goal.dto';
import { User } from '../users/entities/user.entity';

@Injectable()
export class UexamUgoalsService {
  constructor(
    @InjectRepository(UserExamGoal)
    private readonly goalRepo: Repository<UserExamGoal>,
    @Inject('RABBITMQ_SERVICE') private readonly rmqClient: ClientProxy,
  ) {}

  async upsertGoal(
    userId: string,
    dto: CreateExamGoalDto,
  ): Promise<UserExamGoal> {
    let goal = await this.goalRepo.findOne({
      where: { user: { id: userId }, examId: dto.examId },
    });

    if (!goal) {
      goal = this.goalRepo.create({
        user: { id: userId } as User,
        examId: dto.examId,
      });
    }

    if (dto.targetScore !== undefined) goal.targetScore = dto.targetScore;
    if (dto.currentLevel !== undefined) goal.currentLevel = dto.currentLevel;
    if (dto.targetDate !== undefined) goal.targetDate = dto.targetDate;
    if (dto.purpose !== undefined) goal.purpose = dto.purpose;
    if (dto.recentScore !== undefined) goal.recentScore = dto.recentScore;
    if (dto.dailyMinutes !== undefined) goal.dailyMinutes = dto.dailyMinutes;
    if (dto.studyDays !== undefined) goal.studyDays = dto.studyDays;
    if (dto.focusSkills !== undefined) goal.focusSkills = dto.focusSkills;
    if (dto.timeSlot !== undefined) goal.timeSlot = dto.timeSlot;
    if (dto.dailyGoalConfig !== undefined) goal.dailyGoalConfig = dto.dailyGoalConfig;

    const savedGoal = await this.goalRepo.save(goal);

    // Phát event bất đồng bộ sang ai-svc qua RabbitMQ
    await firstValueFrom(
      this.rmqClient.emit('exam_goal.created', {
        userId,
        goalId: savedGoal.id,
        examId: savedGoal.examId,
        targetScore: savedGoal.targetScore,
        targetDate: savedGoal.targetDate,
      }),
    );

    return savedGoal;
  }

  async getGoal(userId: string, examId: number): Promise<UserExamGoal | null> {
    return this.goalRepo.findOne({
      where: { user: { id: userId }, examId },
    });
  }
}
