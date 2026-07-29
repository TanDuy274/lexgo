import { IsNumber, IsOptional, IsString, IsUrl } from 'class-validator';

export class CreatePassageDto {
  /** ID của Part (Part 3/4 cho listening, Part 7 cho reading) */
  @IsNumber()
  partId: number;

  /** ID của PassageType (conversation, article, email...) */
  @IsNumber()
  typeId: number;

  /** Nội dung bài đọc — nullable nếu chỉ có audio */
  @IsOptional()
  @IsString()
  content?: string;

  /** URL audio — đã được FE upload lên MinIO qua pre-signed URL */
  @IsOptional()
  @IsUrl({ require_tld: false })
  audioUrl?: string;

  /** Lời thoại/nội dung nghe (cho Part 3, 4) */
  @IsOptional()
  @IsString()
  transcript?: string;

  /** URL ảnh minh họa — đã được FE upload lên MinIO */
  @IsOptional()
  @IsUrl({ require_tld: false })
  imageUrl?: string;
}
