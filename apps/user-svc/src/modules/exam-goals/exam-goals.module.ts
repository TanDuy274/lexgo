import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { UexamUgoalsController } from './exam-goals.controller';
import { UexamUgoalsService } from './exam-goals.service';
import { UserExamGoal } from './entities/user-exam-goal.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserExamGoal]),
    ClientsModule.register([
      {
        name: 'RABBITMQ_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: [process.env.RABBITMQ_URL || 'amqp://localhost:5672'],
          queue: 'ai_tasks_queue',
          queueOptions: {
            durable: true,
          },
        },
      },
    ]),
  ],
  controllers: [UexamUgoalsController],
  providers: [UexamUgoalsService],
  exports: [UexamUgoalsService],
})
export class UexamUgoalsModule {}
