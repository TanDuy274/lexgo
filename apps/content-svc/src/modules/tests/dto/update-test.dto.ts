import { IsString, IsNumber, IsOptional, IsIn } from 'class-validator';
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
  @IsIn(['listening', 'reading', 'mixed'])
  skill?: string;

  @IsOptional()
  @IsNumber()
  durationMinutes?: number;

  @IsOptional()
  @IsIn(['easy', 'medium', 'hard'])
  difficulty?: string;
}
