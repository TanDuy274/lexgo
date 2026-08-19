import { IsString, IsOptional, IsNumber, IsDateString } from 'class-validator';

export class CreateExamGoalDto {
  @IsNumber()
  examId!: number;

  @IsString()
  @IsOptional()
  targetScore?: string;

  @IsString()
  @IsOptional()
  currentLevel?: string;

  @IsDateString()
  @IsOptional()
  targetDate?: string;
}
