import {
  IsObject,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ArrayMaxSize,
} from 'class-validator';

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

  /** { us, uk }: phiên âm theo giọng (thẻ do AI điền sẵn) */
  @IsOptional()
  @IsObject()
  pronunciationVariants?: Record<string, string | null>;

  /** Câu chứa từ (ngữ cảnh lúc lưu) */
  @IsOptional()
  @IsString()
  exampleSentence?: string;

  /** Phần dưới đây do AI điền sẵn (học viên đã xem và bấm lưu); chỉ dùng khi tạo từ cá nhân mới */
  @IsOptional()
  @IsString()
  meaningEn?: string;

  @IsOptional()
  @IsString()
  exampleTranslation?: string;

  @IsOptional()
  @IsIn(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])
  difficulty?: string;

  /** Họ từ / đồng nghĩa / trái nghĩa: { word, partOfSpeech?, meaningVi? }[] — service lọc lại từng phần tử */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  wordFamily?: unknown[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  synonyms?: unknown[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  antonyms?: unknown[];

  /** { phrase, meaningVi? }[] */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  collocations?: unknown[];
}
