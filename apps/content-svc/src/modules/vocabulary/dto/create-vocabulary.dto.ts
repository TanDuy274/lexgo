import { IsString, IsOptional, IsNumber, IsIn, IsUrl } from 'class-validator';

export class CreateVocabularyDto {
  @IsString()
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

  @IsNumber()
  topicId: number;

  @IsOptional()
  @IsIn(['easy', 'medium', 'hard', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'])
  difficulty?: string;
}
