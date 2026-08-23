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

  async processAttemptSubmitted(userId: string, testId: string, score: number) {
    const currentPath = await this.getCurrentPath(userId);
    if (!currentPath) return;

    let pathUpdated = false;

    // Find in-progress module
    const inProgressModule = currentPath.modules.find(
      (m) => m.status === 'in_progress',
    );
    if (!inProgressModule) return;

    // Find pending task matching the testId
    const targetTask = inProgressModule.tasks.find(
      (t) => t.status === 'pending' && t.referenceId === testId,
    );
    if (!targetTask) return;

    // Mark task as completed
    targetTask.status = 'completed';
    targetTask.completedAt = new Date();
    targetTask.scoreAchieved = score;
    await this.taskRepo.save(targetTask);
    pathUpdated = true;

    // Check if module is completed
    const allTasksCompleted = inProgressModule.tasks.every(
      (t) => t.id === targetTask.id || t.status === 'completed',
    );
    if (allTasksCompleted) {
      inProgressModule.status = 'completed';
      await this.moduleRepo.save(inProgressModule);

      // Unlock next module
      const nextModule = currentPath.modules.find(
        (m) => m.orderIndex === inProgressModule.orderIndex + 1,
      );
      if (nextModule) {
        nextModule.status = 'in_progress';
        await this.moduleRepo.save(nextModule);

        for (const task of nextModule.tasks) {
          if (task.isLocked) {
            task.isLocked = false;
            await this.taskRepo.save(task);
          }
        }
      } else {
        // No more modules, path completed
        currentPath.status = 'completed';
        currentPath.endDate = new Date();
        await this.pathRepo.save(currentPath);
      }
    }

    return pathUpdated;
  }
}
