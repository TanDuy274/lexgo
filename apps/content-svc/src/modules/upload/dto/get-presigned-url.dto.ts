import { IsString, IsIn, IsOptional } from 'class-validator';

export class GetPresignedUrlDto {
  @IsString()
  filename: string;

  @IsString()
  @IsIn([
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/ogg',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/pdf',
  ])
  contentType: string;

  @IsOptional()
  @IsIn(['questions', 'passages', 'vocabulary', 'avatars'])
  folder?: string = 'questions';
}
