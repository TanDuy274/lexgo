import { IsOptional, IsString, MaxLength } from 'class-validator';

/** Học viên sửa từ cá nhân của mình (từ lưu nhanh) */
export class UpdatePersonalVocabDto {
  @IsOptional()
  @IsString()
  meaningVi?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  partOfSpeech?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  pronunciation?: string;

  @IsOptional()
  @IsString()
  exampleSentence?: string;
}
