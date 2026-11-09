import { Controller, Get } from '@nestjs/common';

// Ví dụ BFF endpoint: gộp stats + roadmap + recent-attempts trong 1 request cho màn Dashboard,
// tránh FE phải gọi 3 service riêng lẻ. TODO: gọi song song sang analytics-svc/ai-svc/practice-svc.
@Controller('bff/dashboard')
export class DashboardController {
  @Get()
  getDashboard() {
    return {
      message: 'TODO: gộp dữ liệu từ analytics-svc, ai-svc, practice-svc',
    };
  }
}
