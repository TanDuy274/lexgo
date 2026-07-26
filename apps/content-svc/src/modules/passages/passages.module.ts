import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PassagesService } from './passages.service';
import { PassagesController } from './passages.controller';
import { Passage } from '../questions/entities/passage.entity';
import { Part } from '../taxonomy/entities/part.entity';
import { PassageType } from '../taxonomy/entities/passage-type.entity';
import { Question } from '../questions/entities/question.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Passage, Part, PassageType, Question]),
  ],
  controllers: [PassagesController],
  providers: [PassagesService],
  exports: [PassagesService],
})
export class PassagesModule {}
