import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UattemptsController } from './attempts.controller';
import { UattemptsService } from './attempts.service';
import { Attempt } from './entities/attempt.entity';
import { AttemptAnswer } from './entities/attempt-answer.entity';
import { UscoringModule } from '../scoring/scoring.module';

import { LearningPathsModule } from '../learning-paths/learning-paths.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Attempt, AttemptAnswer]),
    ClientsModule.register([
      {
        name: 'RABBITMQ_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: [process.env.RABBITMQ_URL || 'amqp://localhost:5672'],
          queue: 'attempt.submitted',
          queueOptions: {
            durable: true,
          },
        },
      },
    ]),
    UscoringModule,
    LearningPathsModule,
  ],
  controllers: [UattemptsController],
  providers: [UattemptsService],
  exports: [UattemptsService],
})
export class UattemptsModule {}
