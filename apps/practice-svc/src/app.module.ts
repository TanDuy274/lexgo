import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { typeOrmConfig } from './config/typeorm.config';
import { AttemptsModule } from './modules/attempts/attempts.module';
import { ScoringModule } from './modules/scoring/scoring.module';

@Module({
  imports: [
    TypeOrmModule.forRoot(typeOrmConfig),
    AttemptsModule,
    ScoringModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
