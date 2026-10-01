import { Controller, Post, Body } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

/**
 * Endpoint nội bộ (gọi từ api-gateway).
 * KHÔNG set cookie ở đây — chỉ trả JSON thuần.
 * Cookie được quản lý hoàn toàn tại api-gateway (BFF).
 */
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('verify-email')
  verifyEmail(@Body('token') token: string) {
    return this.authService.verifyEmail(String(token ?? ''));
  }

  @Post('resend-verification')
  resendVerification(@Body('email') email: string) {
    return this.authService.resendVerification(String(email ?? '').trim());
  }

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  /**
   * Được gọi sau khi api-gateway đã xác thực Google OAuth thành công
   * và đã có profile từ Google. KHÔNG expose trực tiếp ra internet.
   */
  @Post('google-login')
  googleLogin(
    @Body()
    profile: {
      providerUid: string;
      email: string;
      fullName: string;
      avatarUrl?: string;
    },
  ) {
    return this.authService.loginWithGoogleProfile(profile);
  }

  @Post('refresh')
  refresh(@Body('refreshToken') refreshToken: string) {
    return this.authService.refresh(refreshToken);
  }

  @Post('logout')
  logout(@Body('refreshToken') refreshToken: string) {
    return this.authService.logout(refreshToken);
  }
}
