import { Module } from '@nestjs/common';
import { UserProxyController } from './user.proxy.controller';
import { ContentProxyController } from './content.proxy.controller';
import { PracticeProxyController } from './practice.proxy.controller';
import { AnalyticsProxyController } from './analytics.proxy.controller';
import { AiProxyController } from './ai.proxy.controller';

@Module({
  controllers: [
    UserProxyController,
    ContentProxyController,
    PracticeProxyController,
    AnalyticsProxyController,
    AiProxyController,
  ],
})
export class ProxyModule {}
