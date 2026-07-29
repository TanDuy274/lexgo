import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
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
      endPoint:  minioConfig.endPoint,
      port:      minioConfig.port,
      useSSL:    minioConfig.useSSL,
      accessKey: minioConfig.accessKey,
      secretKey: minioConfig.secretKey,
    });
    
    // Parse the publicBaseUrl to get the external hostname and port
    const publicUrlObj = new URL(minioConfig.publicBaseUrl);
    const publicHostname = publicUrlObj.hostname;
    const publicPort = publicUrlObj.port ? parseInt(publicUrlObj.port) : (publicUrlObj.protocol === 'https:' ? 443 : 80);
    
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
}
