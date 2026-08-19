import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { typeOrmConfig } from './config/typeorm.config';
import { UattemptsModule } from './modules/attempts/attempts.module';
import { UscoringModule } from './modules/scoring/scoring.module';
import { AuthModule } from './modules/auth/auth.module';
import { LearningPathsModule } from './modules/learning-paths/learning-paths.module';

@Module({
  imports: [
    TypeOrmModule.forRoot(typeOrmConfig),
    AuthModule,
    UattemptsModule,
    UscoringModule,
    LearningPathsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
