import { IsString, MaxLength } from 'class-validator';

export class UploadAvatarDto {
  /** Ảnh dạng data URL base64 (web-client đã thu về 256×256 WebP trước khi gửi) */
  @IsString()
  @MaxLength(400_000, { message: 'Ảnh quá lớn (tối đa khoảng 256 KB)' })
  image!: string;
}
