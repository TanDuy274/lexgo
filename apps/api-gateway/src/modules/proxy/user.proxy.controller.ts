import {
  Controller,
  All,
  Req,
  Res,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import type { Request, Response } from 'express';
import { firstValueFrom } from 'rxjs';

/**
 * /auth/* của user-svc là endpoint nội bộ, chỉ module auth của gateway được gọi
 * (vd. google-login nhận profile do bên gọi tự khai → ai gọi được là đăng nhập thành bất kỳ email nào).
 * Express so khớp route không phân biệt hoa thường và không gộp "//", nên chuẩn hoá trước khi so.
 */
const INTERNAL_AUTH_PATH = /^\/+auth(\/|$)/i;

@Controller('user-svc')
export class UserProxyController {
  constructor(private readonly httpService: HttpService) {}

  @All('*')
  async forward(@Req() req: Request, @Res() res: Response) {
    const cleanUrl = req.url.replace(/^\/user-svc/, '');
    let pathname = cleanUrl.split('?')[0];
    try {
      pathname = decodeURIComponent(pathname);
    } catch {
      // %-encoding hỏng: so trên chuỗi gốc
    }
    if (INTERNAL_AUTH_PATH.test(pathname)) {
      throw new NotFoundException();
    }
    const targetUrl = `${process.env.USER_SVC_URL}${cleanUrl}`;
    try {
      const headers = {
        ...req.headers,
        host: undefined,
        'content-length': undefined,
      };
      const user = (req as any).user;
      if (user && (user.sub || user.id)) {
        headers['x-user-id'] = user.sub || user.id;
      }

      const response = await firstValueFrom(
        this.httpService.request({
          method: req.method,
          url: targetUrl,
          headers,
          data: Object.keys(req.body || {}).length > 0 ? req.body : undefined,
        }),
      );
      res.status(response.status).send(response.data);
    } catch (error: any) {
      if (error.response) {
        res.status(error.response.status).send(error.response.data);
      } else {
        throw new HttpException(error.message, 500);
      }
    }
  }
}
