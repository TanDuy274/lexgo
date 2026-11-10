import { Controller, All, Req, Res, HttpException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import type { Request, Response } from 'express';
import { firstValueFrom } from 'rxjs';
import { Public } from '../auth/public.decorator';

@Public()
@Controller('content-svc')
export class ContentProxyController {
  constructor(private readonly httpService: HttpService) {}

  @All('*')
  async forward(@Req() req: Request, @Res() res: Response) {
    const cleanUrl = req.url.replace(/^\/content-svc/, '');
    const targetUrl = `${process.env.CONTENT_SVC_URL}${cleanUrl}`;
    try {
      const response = await firstValueFrom(
        this.httpService.request({
          method: req.method,
          url: targetUrl,
          headers: {
            ...req.headers,
            host: undefined,
            'content-length': undefined,
          },
          data: Object.keys(req.body || {}).length > 0 ? req.body : undefined,
          maxBodyLength: Infinity,
          maxContentLength: Infinity,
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
