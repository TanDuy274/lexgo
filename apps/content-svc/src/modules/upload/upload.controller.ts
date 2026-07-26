import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { UploadService } from './upload.service';
import { GetPresignedUrlDto } from './dto/get-presigned-url.dto';

/**
 * UploadController — Cấp pre-signed URL để FE upload file trực tiếp lên MinIO.
 * Yêu cầu người dùng đã đăng nhập (bất kỳ role nào).
 */
@Controller('upload')
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  /**
   * GET /api/upload/presigned-url?filename=audio.mp3&contentType=audio/mpeg&folder=questions
   *
   * FE flow:
   * 1. Gọi endpoint này → nhận { uploadUrl, objectUrl }
   * 2. PUT file lên uploadUrl với header Content-Type đúng
   * 3. Lưu objectUrl vào form để submit cùng question/passage
   */
  @Get('presigned-url')
  getPresignedUrl(@Query() dto: GetPresignedUrlDto) {
    return this.uploadService.getPresignedUrl(
      dto.filename,
      dto.contentType,
      dto.folder,
    );
  }
}
