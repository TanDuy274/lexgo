import { IsString, IsOptional, IsArray, IsUUID } from 'class-validator';

export class CreateVocabSetDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  vocabularyIds?: string[];

  @IsOptional()
  isSystem?: boolean;
}
