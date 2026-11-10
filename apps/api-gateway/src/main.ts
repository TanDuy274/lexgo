import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import cookieParser = require('cookie-parser');
import { AppModule } from './app.module';
import { json, urlencoded } from 'express';
import {
  createOriginCheck,
  DEV_ORIGINS,
} from './common/middleware/origin-check.middleware';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  // req.ip = IP người dùng, dùng cho giới hạn tần suất đăng nhập (NFR-9) và nhật ký quản trị (FR-25).
  // Prod có 2 proxy trong mạng Docker: Cloudflare → cloudflared → Traefik → gateway. Nếu chỉ tin 1 chặng
  // (trust proxy = 1) thì req.ip ra IP container cloudflared, mọi người dùng chung một bộ đếm.
  // Tin mọi chặng có IP nội bộ (loopback / 172.x / 10.x / 192.168.x): req.ip = phần tử ngoài cùng bên phải
  // KHÔNG phải IP nội bộ trong X-Forwarded-For, tức IP Cloudflare ghi. Client tự gửi X-Forwarded-For giả thì
  // phần giả nằm bên trái IP thật nên bị bỏ qua. Dev (không có cloudflared) vẫn ra IP Traefik thấy.
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');

  app.use(json({ limit: '50mb' }));
  app.use(urlencoded({ extended: true, limit: '50mb' }));

  app.use(cookieParser());
  app.enableCors({ origin: DEV_ORIGINS, credentials: true });
  // CSRF: chặn POST/PUT/PATCH/DELETE có Origin khác nguồn của trang (AUTH_DESIGN §3.2)
  app.use(createOriginCheck());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // app.setGlobalPrefix('api');
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
bootstrap();
