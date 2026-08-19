import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LearningPath } from './entities/learning-path.entity';
import { LearningPathModule as LPModule } from './entities/learning-path-module.entity';
import { LearningPathTask } from './entities/learning-path-task.entity';

@Injectable()
export class LearningPathsService {
  constructor(
    @InjectRepository(LearningPath)
    private readonly pathRepo: Repository<LearningPath>,
    @InjectRepository(LPModule)
    private readonly moduleRepo: Repository<LPModule>,
    @InjectRepository(LearningPathTask)
    private readonly taskRepo: Repository<LearningPathTask>,
  ) {}

  async createPathFromJson(payload: any) {
    // payload = { userId, goalId, ai_model_version, modules: [...] }

    // Tạo Path
    const path = this.pathRepo.create({
      userId: payload.userId,
      goalId: payload.goalId,
      status: 'active',
      aiModelVersion: payload.ai_model_version,
    });
    const savedPath = await this.pathRepo.save(path);

    // Tạo Modules & Tasks
    let moduleOrder = 1;
    for (const m of payload.modules) {
      const newModule = this.moduleRepo.create({
        pathId: savedPath.id,
        orderIndex: moduleOrder++,
        title: m.title,
        description: m.description,
        focusTags: m.focus_tags,
        status: moduleOrder === 2 ? 'in_progress' : 'locked', // Unlock tuần đầu
      });
      const savedModule = await this.moduleRepo.save(newModule);

      let taskOrder = 1;
      for (const t of m.tasks) {
        const newTask = this.taskRepo.create({
          moduleId: savedModule.id,
          orderIndex: taskOrder++,
          taskType: t.task_type,
          referenceId: t.reference_id,
          estimatedDurationMinutes: t.estimated_duration_minutes,
        });
        await this.taskRepo.save(newTask);
      }
    }

    return savedPath;
  }

  async getCurrentPath(userId: string) {
    return this.pathRepo.findOne({
      where: { userId, status: 'active' },
      relations: {
        modules: {
          tasks: true,
        },
      },
      order: {
        createdAt: 'DESC',
        modules: {
          orderIndex: 'ASC',
          tasks: {
            orderIndex: 'ASC',
          },
        },
      },
    });
  }
}
