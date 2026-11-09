import {
  IsObject,
  IsString,
  IsNumber,
  IsOptional,
  IsIn,
} from 'class-validator';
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

  /** Khung đề: { parts: { P3: { groups: 4 }, P5: { questions: 10 } } } (bỏ qua với full_test) */
  @IsOptional()
  @IsObject()
  blueprint?: {
    parts: Record<string, { questions?: number; groups?: number }>;
  };
}
