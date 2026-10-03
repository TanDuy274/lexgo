import {
  IsString,
  IsOptional,
  IsInt,
  IsIn,
  IsUrl,
  IsNotEmpty,
  MaxLength,
} from 'class-validator';

export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export class CreateVocabularyDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  word: string;

  @IsOptional()
  @IsString()
  language?: string = 'en';

  @IsOptional()
  @IsString()
  partOfSpeech?: string;

  @IsOptional()
  @IsString()
  pronunciation?: string;

  @IsOptional()
  @IsUrl({ require_tld: false })
  audioUrl?: string;

  @IsOptional()
  @IsString()
  meaningVi?: string;

  @IsOptional()
  @IsString()
  meaningEn?: string;

  @IsOptional()
  @IsString()
  exampleSentence?: string;

  @IsInt()
  topicId: number;

  @IsOptional()
  @IsIn(CEFR_LEVELS)
  difficulty?: string;
}
