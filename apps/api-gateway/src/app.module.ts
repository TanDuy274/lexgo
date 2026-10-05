import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ProxyModule } from './modules/proxy/proxy.module';
import { AuthModule } from './modules/auth/auth.module';
import { JwtAuthGuard } from './modules/auth/jwt-auth.guard';
import { AuditModule } from './modules/audit/audit.module';

@Module({
  imports: [ProxyModule, AuthModule, AuditModule],
  controllers: [AppController],
  providers: [
    AppService,
    // Áp dụng JwtAuthGuard globally cho toàn bộ gateway
    // Dùng @Public() decorator để bỏ qua cho các route không cần auth
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
})
export class AppModule {}
