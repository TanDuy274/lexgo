import { Module } from '@nestjs/common';
import { UtaxonomyController } from './taxonomy.controller';
import { UtaxonomyService } from './taxonomy.service';

@Module({
  controllers: [UtaxonomyController],
  providers: [UtaxonomyService],
  exports: [UtaxonomyService],
})
export class UtaxonomyModule {}
