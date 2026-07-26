import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { typeOrmConfig } from './config/typeorm.config';
import { UquestionsModule } from './modules/questions/questions.module';
import { UtaxonomyModule } from './modules/taxonomy/taxonomy.module';
import { UtestsModule } from './modules/tests/tests.module';
import { UvocabularyModule } from './modules/vocabulary/vocabulary.module';
import { AuthModule } from './modules/auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forRoot(typeOrmConfig),
    AuthModule,
    UquestionsModule,
    UtaxonomyModule,
    UtestsModule,
    UvocabularyModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

