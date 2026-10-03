import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DictationTrack } from './entities/dictation-track.entity';
import { DictationProgress } from './entities/dictation-progress.entity';
import { DictationService } from './dictation.service';
import {
  DictationController,
  DictationInternalController,
} from './dictation.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([DictationTrack, DictationProgress]),
    AuthModule,
  ],
  controllers: [DictationController, DictationInternalController],
  providers: [DictationService],
})
export class DictationModule {}
