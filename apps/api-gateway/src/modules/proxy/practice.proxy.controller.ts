import { Controller, All, Req, Res, HttpException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import type { Request, Response } from 'express';
import { firstValueFrom } from 'rxjs';

@Controller('practice-svc')
export class PracticeProxyController {
  constructor(private readonly httpService: HttpService) {}

  @All('*')
  async forward(@Req() req: Request, @Res() res: Response) {
    const cleanUrl = req.url.replace(/^\/practice-svc/, '');
    const targetUrl = `${process.env.PRACTICE_SVC_URL}${cleanUrl}`;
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
