import {
  Controller,
  Post,
  Body,
  Headers,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

/**
 * Endpoint nội bộ (gọi từ api-gateway).
 * KHÔNG set cookie ở đây — chỉ trả JSON thuần.
 * Cookie được quản lý hoàn toàn tại api-gateway (BFF).
 * `x-client-ip`: IP người dùng do gateway gửi kèm, để giới hạn tần suất (NFR-9). Gateway chặn /user-svc/auth/*
 * từ bên ngoài nên người dùng không tự đặt được header này.
 */
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  register(@Body() dto: RegisterDto, @Headers('x-client-ip') ip?: string) {
    return this.authService.register(dto, ip);
  }

  @Post('verify-email')
  verifyEmail(
    @Body('token') token: string,
    @Headers('x-client-ip') ip?: string,
  ) {
    return this.authService.verifyEmail(String(token ?? ''), ip);
  }

  @Post('resend-verification')
  resendVerification(
    @Body('email') email: string,
    @Headers('x-client-ip') ip?: string,
  ) {
    return this.authService.resendVerification(String(email ?? '').trim(), ip);
  }

  @Post('login')
  login(@Body() dto: LoginDto, @Headers('x-client-ip') ip?: string) {
    return this.authService.login(dto, ip);
  }

  @Post('forgot-password')
  forgotPassword(
    @Body() dto: ForgotPasswordDto,
    @Headers('x-client-ip') ip?: string,
  ) {
    return this.authService.forgotPassword(dto.email.trim(), ip);
  }

  /** Gateway gửi userId từ access token đã xác thực; trả cặp token mới như login (gateway đặt lại cookie) */
  @Post('change-password')
  changePassword(@Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(dto);
  }

  @Post('reset-password')
  resetPassword(
    @Body() dto: ResetPasswordDto,
    @Headers('x-client-ip') ip?: string,
  ) {
    return this.authService.resetPassword(dto, ip);
  }

  /**
   * Được gọi sau khi api-gateway đã xác thực Google OAuth thành công
   * và đã có profile từ Google. KHÔNG expose trực tiếp ra internet.
   * Profile do bên gọi tự khai (email trùng thì liên kết vào tài khoản có sẵn) → bắt buộc secret nội bộ.
   */
  @Post('google-login')
  googleLogin(
    @Headers('x-internal-secret') secret: string,
    @Body()
    profile: {
      providerUid: string;
      email: string;
      fullName: string;
      avatarUrl?: string;
    },
  ) {
    if (
      !process.env.INTERNAL_SECRET ||
      secret !== process.env.INTERNAL_SECRET
    ) {
      throw new UnauthorizedException('Sai hoặc thiếu x-internal-secret');
    }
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
