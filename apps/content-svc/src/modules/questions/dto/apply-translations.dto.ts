import { IsArray, IsOptional } from 'class-validator';

/** Body PATCH /questions/internal/translations — chỉ điền chỗ đang trống */
export class ApplyTranslationsDto {
  @IsOptional()
  @IsArray()
  questions?: {
    id: string;
    translation?: string;
    choices?: { id: string; translation?: string }[];
  }[];

  @IsOptional()
  @IsArray()
  passages?: { id: string; translation?: string }[];
}

/** Body PATCH /questions/internal/transcripts — chỉ điền đoạn chưa có transcript */
export class ApplyTranscriptsDto {
  @IsOptional()
  @IsArray()
  passages?: { id: string; transcript?: string }[];
}
