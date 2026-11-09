import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PassagesService } from './passages.service';
import { PassagesController } from './passages.controller';
import { Passage } from '../questions/entities/passage.entity';
import { Question } from '../questions/entities/question.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Passage, Question])],
  controllers: [PassagesController],
  providers: [PassagesService],
})
export class PassagesModule {}
