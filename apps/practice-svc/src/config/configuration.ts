export default () => ({
  port: parseInt(process.env.PORT ?? '3000', 10),
  databaseUrl: process.env.DATABASE_URL,
  // Thêm biến env khác của service tại đây khi cần (RABBITMQ_URL, REDIS_URL, MINIO_*...)
});
