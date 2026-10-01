import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { UploadService } from './upload.service';
import { GetPresignedUrlDto } from './dto/get-presigned-url.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

/**
 * UploadController — Cấp pre-signed URL để FE upload file trực tiếp lên MinIO.
 * Chỉ admin / content manager (chỉ web-admin upload): URL ký PUT cho phép ghi vào bucket public-read.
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
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_manager')
  getPresignedUrl(@Query() dto: GetPresignedUrlDto) {
    return this.uploadService.getPresignedUrl(
      dto.filename,
      dto.contentType,
      dto.folder,
    );
  }
}
