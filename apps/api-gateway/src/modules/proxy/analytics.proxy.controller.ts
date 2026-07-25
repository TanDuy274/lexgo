import { Controller, All, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';

// TODO: forward request nguyên trạng sang analytics-svc (dùng httpService của @nestjs/axios,
// hoặc http-proxy-middleware) — đây chỉ là khung, chưa implement logic forward thật.
@Controller('analytics')
export class UanalyticsProxyController {
  @All('*')
  async forward(@Req() req: Request, @Res() res: Response) {
    res.status(501).json({ message: 'UanalyticsProxyController chưa implement forward logic' });
  }
}
