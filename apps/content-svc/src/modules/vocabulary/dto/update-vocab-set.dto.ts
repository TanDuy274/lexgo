import { IsString, IsOptional, IsNotEmpty, MaxLength } from 'class-validator';

export class UpdateVocabSetDto {
  @IsOptional()
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;
}
