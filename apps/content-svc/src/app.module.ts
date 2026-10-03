import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { typeOrmConfig } from './config/typeorm.config';
import { QuestionsModule } from './modules/questions/questions.module';
import { TaxonomyModule } from './modules/taxonomy/taxonomy.module';
import { TestsModule } from './modules/tests/tests.module';
import { VocabularyModule } from './modules/vocabulary/vocabulary.module';
import { AuthModule } from './modules/auth/auth.module';
import { UploadModule } from './modules/upload/upload.module';
import { PassagesModule } from './modules/passages/passages.module';
import { KnowledgeBaseModule } from './modules/knowledge-base/knowledge-base.module';
import { DictationModule } from './modules/dictation/dictation.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot(typeOrmConfig),
    AuthModule,
    UploadModule,
    PassagesModule,
    QuestionsModule,
    TaxonomyModule,
    TestsModule,
    VocabularyModule,
    KnowledgeBaseModule,
    DictationModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

