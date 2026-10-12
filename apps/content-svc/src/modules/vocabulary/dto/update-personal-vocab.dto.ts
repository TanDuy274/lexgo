import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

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

  /** { us, uk }: phiên âm theo giọng (thẻ do AI điền sẵn) */
  @IsOptional()
  @IsObject()
  pronunciationVariants?: Record<string, string | null>;

  @IsOptional()
  @IsString()
  exampleSentence?: string;
}
