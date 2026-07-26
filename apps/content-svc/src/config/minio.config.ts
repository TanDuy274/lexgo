/**
 * Cấu hình MinIO client cho content-svc.
 * Bucket policy nên được set public-read để objectUrl truy cập được trực tiếp.
 */
export const minioConfig = {
  endPoint:  process.env.MINIO_ENDPOINT?.replace(/https?:\/\//, '').split(':')[0] ?? 'minio',
  port:      parseInt(process.env.MINIO_PORT ?? '9000'),
  useSSL:    process.env.MINIO_USE_SSL === 'true',
  accessKey: process.env.MINIO_ACCESS_KEY ?? '',
  secretKey: process.env.MINIO_SECRET_KEY ?? '',
  bucket:    process.env.MINIO_BUCKET ?? 'content',
  publicBaseUrl: process.env.MINIO_PUBLIC_URL ?? 'http://localhost:9000',
};
