import { IsString, IsNumber, IsOptional, IsIn, IsArray, IsUUID } from 'class-validator';
import { TEST_TYPES } from './create-test.dto';
import type { TestType } from './create-test.dto';

export class UpdateTestDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsNumber()
  examId?: number;

  @IsOptional()
  @IsIn(TEST_TYPES)
  type?: TestType;

  @IsOptional()
  @IsNumber()
  durationMinutes?: number;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  questionIds?: string[];
}
