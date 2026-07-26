import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { typeOrmConfig } from './config/typeorm.config';
import { AuthModule } from './modules/auth/auth.module';
import { UexamUgoalsModule } from './modules/exam-goals/exam-goals.module';
import { UusersModule } from './modules/users/users.module';

@Module({
  imports: [
    TypeOrmModule.forRoot(typeOrmConfig),
    AuthModule,
    UexamUgoalsModule,
    UusersModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
