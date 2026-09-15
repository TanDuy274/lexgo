import { IsNotEmpty, IsString, IsOptional } from 'class-validator';

export class QuickSaveVocabDto {
  @IsNotEmpty()
  @IsString()
  word!: string;

  @IsOptional()
  @IsString()
  meaningVi?: string;

  @IsOptional()
  @IsString()
  partOfSpeech?: string;

  @IsOptional()
  @IsString()
  pronunciation?: string;

  @IsOptional()
  @IsString()
  exampleSentence?: string;

  // No topicId required for Quick Save, we will use a generic one or null (if nullable)
}
