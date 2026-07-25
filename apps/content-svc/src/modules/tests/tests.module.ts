import { Module } from '@nestjs/common';
import { UtestsController } from './tests.controller';
import { UtestsService } from './tests.service';

@Module({
  controllers: [UtestsController],
  providers: [UtestsService],
  exports: [UtestsService],
})
export class UtestsModule {}
