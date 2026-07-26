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
   * GET /api/auth/verify-email?token=...
   * Redirect về trang login sau khi xác minh thành công.
   */
  @Public()
  @Get('verify-email')
  async verifyEmail(
    @Query('token') token: string,
    @Res() res: Response,
  ) {
    try {
      await firstValueFrom(
        this.http.get(`${process.env.USER_SVC_URL}/auth/verify-email`, {
          params: { token },
        }),
      );
      // Redirect về trang login sau khi verify xong
      return res.redirect(`${process.env.FE_URL ?? 'http://localhost'}/login?verified=true`);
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

    res.clearCookie('access_token');
    res.clearCookie('refresh_token', { path: '/api/auth/refresh' });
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
