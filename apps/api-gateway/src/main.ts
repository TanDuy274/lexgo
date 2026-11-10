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
  // Sau Traefik (1 proxy): req.ip = IP người dùng do Traefik ghi vào X-Forwarded-For. Traefik không tin X-Forwarded-For
  // client tự gửi, nên không giả IP được. Dùng cho giới hạn tần suất đăng nhập (NFR-9) và nhật ký quản trị (FR-25).
  app.set('trust proxy', 1);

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
