import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { UserProxyController } from './user.proxy.controller';
import { ContentProxyController } from './content.proxy.controller';
import { PracticeProxyController } from './practice.proxy.controller';
import { AnalyticsProxyController } from './analytics.proxy.controller';
import { AiProxyController } from './ai.proxy.controller';

@Module({
  imports: [HttpModule],
  controllers: [
    UserProxyController,
    ContentProxyController,
    PracticeProxyController,
    AnalyticsProxyController,
    AiProxyController,
  ],
})
export class ProxyModule {}
