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

  @IsString()
  @IsOptional()
  purpose?: string;

  @IsString()
  @IsOptional()
  recentScore?: string;

  @IsNumber()
  @IsOptional()
  dailyMinutes?: number;

  @IsOptional()
  studyDays?: string[];

  @IsOptional()
  focusSkills?: string[];

  @IsString()
  @IsOptional()
  timeSlot?: string;

  @IsOptional()
  dailyGoalConfig?: any;
}
