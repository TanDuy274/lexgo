import { DataSourceOptions } from 'typeorm';

/**
 * TypeORM KHÔNG tự đọc ?schema=... trong DATABASE_URL — phải khai báo "schema" tường minh
 * ở đây, nếu không mọi bảng sẽ bị tạo nhầm vào schema "public".
 *
 * DB_SCHEMA nên đặt cứng theo từng service (không đọc từ .env chung), vì mỗi service CHỈ
 * được sở hữu đúng 1 schema — không nên để schema trở thành biến cấu hình linh hoạt.
 */
const DB_SCHEMA = 'practice_svc'; // vd: 'content_svc', 'practice_svc', 'user_svc'

export const typeOrmConfig: DataSourceOptions = {
  type: 'postgres',
  url: process.env.DATABASE_URL,
  schema: DB_SCHEMA,
  entities: ['dist/**/*.entity.js'],
  migrations: ['dist/database/migrations/*.js'],
  synchronize: false, // KHÔNG bật true sau khi đã có dữ liệu thật — dùng migration
};
