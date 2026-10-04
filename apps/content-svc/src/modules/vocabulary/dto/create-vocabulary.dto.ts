import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  ValidateNested,
  IsString,
  IsOptional,
  IsInt,
  IsIn,
  IsUrl,
  IsNotEmpty,
  MaxLength,
} from 'class-validator';

export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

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
  @IsIn(CEFR_LEVELS)
  difficulty?: string;
}
