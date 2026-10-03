import { IsNotEmpty, IsString, IsOptional, MaxLength } from 'class-validator';

/**
 * Lưu nhanh một từ vào "Sổ tay lưu trữ" của học viên. Có sẵn trong kho chung (đã duyệt) thì dùng lại
 * từ đó; chưa có thì tạo từ cá nhân (chỉ học viên thấy).
 */
export class QuickSaveVocabDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  word!: string;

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

  /** Câu chứa từ (ngữ cảnh lúc lưu) */
  @IsOptional()
  @IsString()
  exampleSentence?: string;
}
