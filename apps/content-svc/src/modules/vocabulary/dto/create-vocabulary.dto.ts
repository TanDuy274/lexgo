import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  ValidateNested,
  IsString,
  IsObject,
  IsOptional,
  IsInt,
  IsIn,
  IsUrl,
  IsNotEmpty,
  MaxLength,
} from 'class-validator';

export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/** Thang cấp độ theo ngôn ngữ của từ (TOEIC / IELTS: CEFR, tiếng Trung: HSK, tiếng Nhật: JLPT) */
export const LEVELS_BY_LANGUAGE: Record<string, string[]> = {
  en: CEFR_LEVELS,
  zh: ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'],
  ja: ['N5', 'N4', 'N3', 'N2', 'N1'],
};
export const ALL_LEVELS = Object.values(LEVELS_BY_LANGUAGE).flat();
/** Cấp độ mặc định khi thiếu / sai thang: mức giữa của thang */
export const defaultLevel = (language = 'en') => {
  const levels = LEVELS_BY_LANGUAGE[language] ?? CEFR_LEVELS;
  return levels[Math.floor((levels.length - 1) / 2)];
};
export const levelFits = (language: string | undefined, level?: string) =>
  !!level &&
  (LEVELS_BY_LANGUAGE[language ?? 'en'] ?? CEFR_LEVELS).includes(level);

export class RelatedWordDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  word: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  partOfSpeech?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  meaningVi?: string;
}

export class CollocationDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(150)
  phrase: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  meaningVi?: string;
}

export class CreateVocabularyDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  word: string;

  @IsOptional()
  @IsIn(Object.keys(LEVELS_BY_LANGUAGE))
  language?: string = 'en';

  @IsOptional()
  @IsString()
  partOfSpeech?: string;

  @IsOptional()
  @IsString()
  pronunciation?: string;

  /** { us: "/…/", uk: "/…/" }: phiên âm theo giọng (tiếng Anh); null / rỗng = gỡ giọng đó */
  @IsOptional()
  @IsObject()
  pronunciationVariants?: Record<string, string | null>;

  @IsOptional()
  @IsUrl({ require_tld: false })
  audioUrl?: string;

  /** { us: url, uk: url }: giọng đọc theo accent (AI điền sinh sẵn); null / thiếu khoá = không có */
  @IsOptional()
  @IsObject()
  audioVariants?: Record<string, string | null>;

  @IsOptional()
  @IsString()
  meaningVi?: string;

  @IsOptional()
  @IsString()
  meaningEn?: string;

  @IsOptional()
  @IsString()
  exampleSentence?: string;

  @IsOptional()
  @IsString()
  exampleTranslation?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => RelatedWordDto)
  wordFamily?: RelatedWordDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => RelatedWordDto)
  synonyms?: RelatedWordDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => RelatedWordDto)
  antonyms?: RelatedWordDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => CollocationDto)
  collocations?: CollocationDto[];

  @IsInt()
  topicId: number;

  @IsOptional()
  @IsIn(ALL_LEVELS)
  difficulty?: string;
}
