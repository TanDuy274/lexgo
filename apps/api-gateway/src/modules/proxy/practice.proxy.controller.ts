import { Controller, All, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';

// TODO: forward request nguyên trạng sang practice-svc (dùng httpService của @nestjs/axios,
// hoặc http-proxy-middleware) — đây chỉ là khung, chưa implement logic forward thật.
@Controller('practice')
export class UpracticeProxyController {
  @All('*')
  async forward(@Req() req: Request, @Res() res: Response) {
    res.status(501).json({ message: 'UpracticeProxyController chưa implement forward logic' });
  }
}
