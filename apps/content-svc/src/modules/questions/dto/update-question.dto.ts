import { IsOptional, IsString, IsUrl, IsIn, IsArray, IsNumber, ValidateNested, ArrayMinSize, ArrayMaxSize, Length, IsBoolean } from 'class-validator';
import { Type } from 'class-transformer';

class UpdateChoiceDto {
  @IsString() @Length(1, 1) label: string;
  @IsString() content: string;
  @IsBoolean() isCorrect: boolean;
}

export class UpdateQuestionDto {
  @IsOptional() @IsString() content?: string;
  @IsOptional() @IsUrl() audioUrl?: string;
  @IsOptional() @IsIn(['easy', 'medium', 'hard']) difficulty?: string;
  @IsOptional() @IsString() explanation?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateChoiceDto)
  @ArrayMinSize(2) @ArrayMaxSize(4)
  choices?: UpdateChoiceDto[];

  @IsOptional() @IsArray() @IsNumber({}, { each: true }) grammarTopicIds?: number[];
  @IsOptional() @IsArray() @IsNumber({}, { each: true }) vocabTopicIds?: number[];
  @IsOptional() @IsArray() @IsNumber({}, { each: true }) questionFormatIds?: number[];
}
