import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '.env.local') });

if (!process.env.DATABASE_URL) {
  throw new Error(
    'DATABASE_URL chưa được nạp — kiểm tra file .env.local có tồn tại đúng chỗ không',
  );
}

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  schema: 'practice_svc',
  entities: ['src/**/*.entity.ts'],
  migrations: ['src/database/migrations/*.ts'],
});
