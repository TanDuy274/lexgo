import { IsString, IsNumber, IsOptional, IsIn } from 'class-validator';

export class UpdateTestDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsNumber()
  examId?: number;

  @IsOptional()
  @IsIn(['full', 'mini', 'part'])
  type?: string;

  @IsOptional()
  @IsNumber()
  durationMinutes?: number;
}
