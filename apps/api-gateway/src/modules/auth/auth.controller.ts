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
import { isAxiosError } from 'axios';
import { Public } from './public.decorator';
import { AuditService } from '../audit/audit.service';

const COOKIE_BASE = {
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === 'true',
  domain: process.env.COOKIE_DOMAIN || undefined,
  sameSite: 'lax' as const,
};

/** Payload access token (JwtAuthGuard gắn vào req.user) */
type JwtUser = { sub: string; username: string; roles?: string[] };
/** Cặp token user-svc trả về (login, verify-email, change-password) */
type AuthTokens = { accessToken: string; rawRefreshToken: string | null; expiresAt: string };

/** IP người dùng gửi kèm sang user-svc để giới hạn tần suất (NFR-9); req.ip đúng nhờ `trust proxy` ở main.ts */
const clientIp = (req: Request) => ({
  headers: { 'x-client-ip': req.ip ?? 'unknown' },
});

@Controller('auth')
export class AuthController {
  constructor(
    private readonly http: HttpService,
    private readonly audit: AuditService,
  ) {}

  /**
   * POST /api/auth/register
   * Public: không yêu cầu đăng nhập.
   */
  @Public()
  @Post('register')
  async register(@Body() body: unknown, @Req() req: Request) {
    try {
      const { data } = await firstValueFrom(
        this.http.post(
          `${process.env.USER_SVC_URL}/auth/register`,
          body,
          clientIp(req),
        ),
      );
      return data;
    } catch (error: any) {
      if (error.response)
        throw new HttpException(error.response.data, error.response.status);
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
    const feUrl = (
      process.env.APP_PUBLIC_URL ??
      process.env.FE_URL ??
      'http://localhost'
    ).replace(/\/+$/, '');
    return res.redirect(
      `${feUrl}/verify-email?token=${encodeURIComponent(token ?? '')}`,
    );
  }

  /**
   * POST /api/auth/verify-email { token }
   * Xác minh email rồi đăng nhập luôn: set httpOnly cookies như login, trả user info.
   */
  @Public()
  @Post('verify-email')
  async verifyEmail(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const { data } = await firstValueFrom(
        this.http.post(
          `${process.env.USER_SVC_URL}/auth/verify-email`,
          body,
          clientIp(req),
        ),
      );
      this.setAuthCookies(res, data);
      return { user: data.user };
    } catch (error: any) {
      if (error.response)
        throw new HttpException(error.response.data, error.response.status);
      throw error;
    }
  }

  /**
   * POST /api/auth/resend-verification { email }
   * Public: gửi lại mail xác minh cho tài khoản chưa xác minh.
   */
  @Public()
  @Post('resend-verification')
  async resendVerification(@Body() body: unknown, @Req() req: Request) {
    try {
      const { data } = await firstValueFrom(
        this.http.post(
          `${process.env.USER_SVC_URL}/auth/resend-verification`,
          body,
          clientIp(req),
        ),
      );
      return data;
    } catch (error: any) {
      if (error.response)
        throw new HttpException(error.response.data, error.response.status);
      throw error;
    }
  }

  /**
   * POST /api/auth/forgot-password { email }
   * Public: gửi link đặt lại mật khẩu (luôn cùng một thông báo, không lộ email nào đã đăng ký).
   */
  @Public()
  @Post('forgot-password')
  forgotPassword(@Body() body: unknown, @Req() req: Request) {
    return this.postToUserSvc('/auth/forgot-password', body, req);
  }

  /**
   * POST /api/auth/reset-password { token, password, confirmPassword }
   * Public: đặt mật khẩu mới bằng token trong mail. Không tự đăng nhập; mọi phiên cũ bị thu hồi.
   */
  @Public()
  @Post('reset-password')
  resetPassword(@Body() body: unknown, @Req() req: Request) {
    return this.postToUserSvc('/auth/reset-password', body, req);
  }

  /**
   * POST /api/auth/change-password { currentPassword?, newPassword, confirmPassword }
   * Cần đăng nhập: userId lấy từ access token (JwtAuthGuard), không nhận từ body. user-svc thu hồi mọi phiên cũ và
   * trả cặp token mới → đặt lại cookie để thiết bị này vẫn đăng nhập. Tài khoản quản trị: ghi nhật ký (FR-25).
   */
  @Post('change-password')
  async changePassword(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = (req as Request & { user: JwtUser }).user;
    const b = (body ?? {}) as Record<string, unknown>;
    let statusCode = 201;
    try {
      const data = (await this.postToUserSvc(
        '/auth/change-password',
        {
          userId: user.sub,
          currentPassword: b.currentPassword,
          newPassword: b.newPassword,
          confirmPassword: b.confirmPassword,
        },
        req,
      )) as AuthTokens;
      this.setAuthCookies(res, data);
      return { message: 'Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.' };
    } catch (error) {
      if (error instanceof HttpException) statusCode = error.getStatus();
      throw error;
    } finally {
      if (user.roles?.some((r) => r === 'admin' || r === 'content_manager')) {
        const { ip, userAgent } = AuditService.context(req);
        this.audit.send({
          actorId: user.sub,
          actorUsername: user.username,
          actorRoles: user.roles,
          service: 'auth',
          method: 'POST',
          path: '/change-password',
          statusCode,
          ip,
          userAgent,
        });
      }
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
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const { data } = await firstValueFrom(
        this.http.post(
          `${process.env.USER_SVC_URL}/auth/login`,
          body,
          clientIp(req),
        ),
      );
      this.setAuthCookies(res, data);
      this.auditAdminLogin(req, body, 201, data.user);
      return { user: data.user };
    } catch (error) {
      if (isAxiosError(error) && error.response) {
        this.auditAdminLogin(req, body, error.response.status);
        throw new HttpException(
          error.response.data as Record<string, unknown>,
          error.response.status,
        );
      }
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
      if (error.response)
        throw new HttpException(error.response.data, error.response.status);
      throw error;
    }
  }

  /**
   * POST /api/auth/logout
   * Xoá refresh_token ở DB (qua user-svc) và clear tất cả auth cookies.
   */
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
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

  /** Chuyển tiếp sang user-svc kèm IP người dùng; lỗi của user-svc trả nguyên mã + nội dung cho client */
  private async postToUserSvc(
    path: string,
    body: unknown,
    req: Request,
  ): Promise<unknown> {
    try {
      const { data } = await firstValueFrom(
        this.http.post<unknown>(
          `${process.env.USER_SVC_URL}${path}`,
          body,
          clientIp(req),
        ),
      );
      return data;
    } catch (error) {
      if (isAxiosError(error) && error.response) {
        throw new HttpException(
          error.response.data as Record<string, unknown>,
          error.response.status,
        );
      }
      throw error;
    }
  }

  /** FR-25: mọi lần đăng nhập cổng quản trị (cả thất bại: dấu hiệu dò mật khẩu tài khoản quản trị) */
  private auditAdminLogin(
    req: Request,
    body: unknown,
    statusCode: number,
    user?: { id: string; username: string; roles: string[] },
  ) {
    const b = (body ?? {}) as { portal?: string; usernameOrEmail?: string };
    if (b.portal !== 'admin') return;
    // Cổng đã biết từ body.portal, không dựa vào header x-admin-request
    const { ip, userAgent } = AuditService.context(req);
    this.audit.send({
      actorId: user?.id,
      actorUsername: user?.username,
      actorRoles: user?.roles,
      service: 'auth',
      method: 'POST',
      path: '/login',
      statusCode,
      // Lần thất bại: chưa biết là ai, chỉ ghi tên đăng nhập đã nhập
      detail: {
        portal: 'admin',
        ...(user
          ? {}
          : { attempted: String(b.usernameOrEmail ?? '').slice(0, 100) }),
      },
      ip,
      userAgent,
    });
  }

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
