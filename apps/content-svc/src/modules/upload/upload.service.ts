import {
  BadRequestException,
  Injectable,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import * as Minio from 'minio';
import { v4 as uuidv4 } from 'uuid';
import * as path from 'path';
import { minioConfig } from '../../config/minio.config';

@Injectable()
export class UploadService implements OnModuleInit {
  private readonly logger = new Logger(UploadService.name);
  private readonly client: Minio.Client;
  private readonly presignedClient: Minio.Client;
  private readonly bucket: string;
  private readonly publicBaseUrl: string;

  constructor() {
    this.client = new Minio.Client({
      endPoint: minioConfig.endPoint,
      port: minioConfig.port,
      useSSL: minioConfig.useSSL,
      accessKey: minioConfig.accessKey,
      secretKey: minioConfig.secretKey,
    });

    // Parse the publicBaseUrl to get the external hostname and port
    const publicUrlObj = new URL(minioConfig.publicBaseUrl);
    const publicHostname = publicUrlObj.hostname;
    const publicPort = publicUrlObj.port
      ? parseInt(publicUrlObj.port)
      : publicUrlObj.protocol === 'https:'
        ? 443
        : 80;

    this.presignedClient = new Minio.Client({
      endPoint: publicHostname,
      port: publicPort,
      useSSL: publicUrlObj.protocol === 'https:',
      accessKey: minioConfig.accessKey,
      secretKey: minioConfig.secretKey,
      region: 'us-east-1',
    });

    this.bucket = minioConfig.bucket;
    this.publicBaseUrl = minioConfig.publicBaseUrl;
  }

  /**
   * Khi service khởi động: đảm bảo bucket tồn tại và có policy public-read.
   */
  async onModuleInit() {
    try {
      const exists = await this.client.bucketExists(this.bucket);
      if (!exists) {
        await this.client.makeBucket(this.bucket, 'us-east-1');
        this.logger.log(`Bucket "${this.bucket}" created.`);
      }

      // Set policy public-read để objectUrl có thể truy cập không cần signed GET URL
      const policy = JSON.stringify({
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Principal: { AWS: ['*'] },
            Action: ['s3:GetObject'],
            Resource: [`arn:aws:s3:::${this.bucket}/*`],
          },
        ],
      });
      await this.client.setBucketPolicy(this.bucket, policy);
      this.logger.log(`Bucket "${this.bucket}" policy set to public-read.`);
    } catch (err) {
      this.logger.error('MinIO init failed:', err);
    }
  }

  /**
   * Tạo pre-signed PUT URL cho FE upload file trực tiếp lên MinIO.
   * @param filename - tên file gốc (lấy extension)
   * @param contentType - MIME type (chỉ dùng để FE đặt header Content-Type khi PUT)
   * @param folder - thư mục trong bucket (questions|passages|vocabulary|avatars)
   * @returns { uploadUrl, objectUrl }
   */
  async getPresignedUrl(
    filename: string,
    contentType: string,
    folder: string = 'questions',
  ): Promise<{ uploadUrl: string; objectUrl: string }> {
    const ext = path.extname(filename) || '';
    const objectKey = `${folder}/${uuidv4()}${ext}`;

    // presignedPutObject: URL có hiệu lực 10 phút (600 giây)
    // presignedPutObject: URL có hiệu lực 10 phút (600 giây)
    // Dùng presignedClient để ký bằng public hostname (tránh 403 Signature Does Not Match từ trình duyệt)
    const uploadUrl = await this.presignedClient.presignedPutObject(
      this.bucket,
      objectKey,
      600,
    );

    // Public URL sau khi FE upload xong
    const objectUrl = `${this.publicBaseUrl}/${this.bucket}/${objectKey}`;

    return { uploadUrl, objectUrl };
  }

  /**
   * Ảnh đại diện của người dùng (mọi tài khoản đã đăng nhập): nhận data URL, kiểm tra loại ảnh bằng chữ ký đầu file
   * (không tin phần khai báo), tối đa 256 KB, lưu vào `avatars/<userId>/<uuid>.<ext>`. Thư mục theo user để user-svc
   * chỉ nhận URL nằm trong thư mục của chính người đó. Ảnh cũ không xóa (vài chục KB mỗi lần đổi).
   */
  async uploadAvatar(
    userId: string,
    dataUrl: string,
  ): Promise<{ url: string }> {
    const match = /^data:image\/[a-z+]+;base64,([A-Za-z0-9+/]+={0,2})$/.exec(
      dataUrl.trim(),
    );
    if (!match)
      throw new BadRequestException(
        'Ảnh phải là data URL base64 (PNG, JPEG hoặc WebP)',
      );
    const buffer = Buffer.from(match[1], 'base64');
    if (buffer.length > AVATAR_MAX_BYTES)
      throw new BadRequestException('Ảnh tối đa 256 KB');
    const kind = sniffImage(buffer);
    if (!kind)
      throw new BadRequestException('Chỉ nhận ảnh PNG, JPEG hoặc WebP');

    const key = `avatars/${userId}/${uuidv4()}.${kind.ext}`;
    await this.client.putObject(this.bucket, key, buffer, buffer.length, {
      'Content-Type': kind.mime,
    });
    return { url: `${this.publicBaseUrl}/${this.bucket}/${key}` };
  }
}

const AVATAR_MAX_BYTES = 256 * 1024;

/** Nhận diện ảnh bằng chữ ký đầu file (magic bytes) */
function sniffImage(b: Buffer): { mime: string; ext: string } | null {
  if (
    b.length > 8 &&
    b
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)
    return { mime: 'image/jpeg', ext: 'jpg' };
  if (
    b.length > 12 &&
    b.toString('ascii', 0, 4) === 'RIFF' &&
    b.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}
