import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { UploadService } from './upload.service';
import { GetPresignedUrlDto } from './dto/get-presigned-url.dto';
import { UploadAvatarDto } from './dto/upload-avatar.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';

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
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('question.manage', 'vocabulary.manage', 'knowledge_base.manage')
  getPresignedUrl(@Query() dto: GetPresignedUrlDto) {
    return this.uploadService.getPresignedUrl(
      dto.filename,
      dto.contentType,
      dto.folder,
    );
  }

  /**
   * POST /api/upload/avatar { image: dataURL } → { url } — ảnh đại diện, mọi tài khoản đã đăng nhập.
   * Server tự lưu (không cấp URL ký cho học viên): kiểm tra loại ảnh, giới hạn dung lượng, cố định thư mục theo user.
   * Lưu URL vào hồ sơ là việc của user-svc (PATCH /users/me).
   */
  @Post('avatar')
  @UseGuards(JwtAuthGuard)
  uploadAvatar(
    @Body() dto: UploadAvatarDto,
    @Req() req: { user: { sub: string } },
  ) {
    return this.uploadService.uploadAvatar(req.user.sub, dto.image);
  }
}
