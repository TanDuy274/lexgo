import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule, type JwtSignOptions } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { User } from '../users/entities/user.entity';
import { OAuthAccount } from './entities/oauth-account.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { EmailVerificationToken } from './entities/email-verification-token.entity';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { RateLimitService } from './rate-limit.service';
import { Role } from './entities/role.entity';
import { Permission } from './entities/permission.entity';
import { PermissionsService } from './permissions.service';
import { RolesController } from './roles.controller';
import { MailModule } from '../mail/mail.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      OAuthAccount,
      RefreshToken,
      EmailVerificationToken,
      PasswordResetToken,
      Role,
      Permission,
    ]),
    MailModule,
    JwtModule.register({
      privateKey: process.env.JWT_PRIVATE_KEY,
      publicKey: process.env.JWT_PUBLIC_KEY,
      signOptions: {
        algorithm: 'RS256',
        // Thiếu dòng này thì access token không có `exp` → dùng được mãi, kể cả sau khi đăng xuất / khoá / đổi role.
        // Cookie access_token ở gateway sống 15 phút, giữ hai giá trị bằng nhau.
        expiresIn: (process.env.JWT_EXPIRES_IN ||
          '15m') as JwtSignOptions['expiresIn'],
      },
    }),
  ],
  controllers: [AuthController, RolesController],
  providers: [AuthService, RateLimitService, PermissionsService],
  exports: [AuthService, JwtModule, PermissionsService],
})
export class AuthModule {}
