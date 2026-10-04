import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  Res,
  Query,
  HttpException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import type { Request, Response } from 'express';
import { firstValueFrom } from 'rxjs';
import { Public } from './public.decorator';

const COOKIE_BASE = {
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === 'true',
  domain: process.env.COOKIE_DOMAIN || undefined,
  sameSite: 'lax' as const,
};

@Controller('auth')
export class AuthController {
  constructor(private readonly http: HttpService) {}

  /**
   * POST /api/auth/register
   * Public: không yêu cầu đăng nhập.
   */
  @Public()
  @Post('register')
  async register(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    try {
      const { data } = await firstValueFrom(
        this.http.post(`${process.env.USER_SVC_URL}/auth/register`, body),
      );
      return data;
    } catch (error: any) {
      if (error.response) throw new HttpException(error.response.data, error.response.status);
      throw error;
    }
  }

  /**
   * GET /api/auth/verify-email?token=... — link kiểu cũ trong các mail đã gửi trước đây.
   * Không xác minh ở GET (trình quét link của hộp thư sẽ mở trước); chuyển sang trang /verify-email
   * để người dùng tự bấm "Xác nhận email".
   */
  @Public()
  @Get('verify-email')
  verifyEmailLegacy(@Query('token') token: string, @Res() res: Response) {
    const feUrl = (process.env.APP_PUBLIC_URL ?? process.env.FE_URL ?? 'http://localhost').replace(/\/+$/, '');
    return res.redirect(`${feUrl}/verify-email?token=${encodeURIComponent(token ?? '')}`);
  }

  /**
   * POST /api/auth/verify-email { token }
   * Xác minh email rồi đăng nhập luôn: set httpOnly cookies như login, trả user info.
   */
  @Public()
  @Post('verify-email')
  async verifyEmail(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const { data } = await firstValueFrom(
        this.http.post(`${process.env.USER_SVC_URL}/auth/verify-email`, body),
      );
      this.setAuthCookies(res, data);
      return { user: data.user };
    } catch (error: any) {
      if (error.response) throw new HttpException(error.response.data, error.response.status);
      throw error;
    }
  }

  /**
   * POST /api/auth/resend-verification { email }
   * Public: gửi lại mail xác minh cho tài khoản chưa xác minh.
   */
  @Public()
  @Post('resend-verification')
  async resendVerification(@Body() body: unknown) {
    try {
      const { data } = await firstValueFrom(
        this.http.post(`${process.env.USER_SVC_URL}/auth/resend-verification`, body),
      );
      return data;
    } catch (error: any) {
      if (error.response) throw new HttpException(error.response.data, error.response.status);
      throw error;
    }
  }

  /**
   * POST /api/auth/login
   * Set httpOnly cookies sau khi đăng nhập thành công.
   * Trả user info trong body, KHÔNG trả token.
   */
  @Public()
  @Post('login')
  async login(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const { data } = await firstValueFrom(
        this.http.post(`${process.env.USER_SVC_URL}/auth/login`, body),
      );
      this.setAuthCookies(res, data);
      return { user: data.user };
    } catch (error: any) {
      if (error.response) throw new HttpException(error.response.data, error.response.status);
      throw error;
    }
  }

  /**
   * POST /api/auth/refresh
   * Đọc refresh_token cookie → gọi user-svc → set cookies mới.
   * rawRefreshToken === null trong grace period → KHÔNG ghi đè refresh_token cookie.
   */
  @Public()
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = (req.cookies as Record<string, string>)?.refresh_token;
    try {
      const { data } = await firstValueFrom(
        this.http.post(`${process.env.USER_SVC_URL}/auth/refresh`, {
          refreshToken,
        }),
      );

      // Luôn set access_token mới
      res.cookie('access_token', data.accessToken, {
        ...COOKIE_BASE,
        maxAge: 15 * 60 * 1000, // 15 phút
      });

      // Grace period: rawRefreshToken === null → giữ nguyên refresh_token cookie cũ
      if (data.rawRefreshToken) {
        const maxAge = new Date(data.expiresAt).getTime() - Date.now();
        res.cookie('refresh_token', data.rawRefreshToken, {
          ...COOKIE_BASE,
          sameSite: 'strict',
          path: '/api/auth/refresh',
          maxAge,
        });
      }

      return { user: data.user };
    } catch (error: any) {
      if (error.response) throw new HttpException(error.response.data, error.response.status);
      throw error;
    }
  }

  /**
   * POST /api/auth/logout
   * Xoá refresh_token ở DB (qua user-svc) và clear tất cả auth cookies.
   */
  @Post('logout')
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = (req.cookies as Record<string, string>)?.refresh_token;
    try {
      await firstValueFrom(
        this.http.post(`${process.env.USER_SVC_URL}/auth/logout`, {
          refreshToken,
        }),
      );
    } catch {
      // Kể cả khi user-svc lỗi, vẫn xoá cookie ở client
    }

    // Trình duyệt chỉ xoá khi domain/path khớp lúc set (có COOKIE_DOMAIN mà xoá thiếu domain thì cookie vẫn còn)
    res.clearCookie('access_token', COOKIE_BASE);
    res.clearCookie('refresh_token', {
      ...COOKIE_BASE,
      sameSite: 'strict',
      path: '/api/auth/refresh',
    });
    return { success: true };
  }

  /**
   * GET /api/auth/me
   * Trả thông tin user hiện tại từ JWT payload (đã được JwtAuthGuard gắn vào request).
   * FE dùng endpoint này để khởi tạo auth state khi F5 trang.
   */
  @Get('me')
  me(@Req() req: Request) {
    return (req as any).user ?? null;
  }

  // ─── Private helpers ───

  private setAuthCookies(res: Response, data: any) {
    res.cookie('access_token', data.accessToken, {
      ...COOKIE_BASE,
      maxAge: 15 * 60 * 1000, // 15 phút
    });
    if (data.rawRefreshToken) {
      const maxAge = new Date(data.expiresAt).getTime() - Date.now();
      res.cookie('refresh_token', data.rawRefreshToken, {
        ...COOKIE_BASE,
        sameSite: 'strict',
        path: '/api/auth/refresh',
        maxAge,
      });
    }
  }
}
