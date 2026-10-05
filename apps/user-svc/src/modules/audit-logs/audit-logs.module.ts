import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { AuditLog } from './entities/audit-log.entity';
import { AuditLogsController } from './audit-logs.controller';
import { AuditLogsService } from './audit-logs.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLog]),
    // JwtAuthGuard của GET /audit-logs chỉ cần public key để verify token RS256
    JwtModule.register({ publicKey: process.env.JWT_PUBLIC_KEY }),
  ],
  controllers: [AuditLogsController],
  providers: [AuditLogsService],
})
export class AuditLogsModule {}
