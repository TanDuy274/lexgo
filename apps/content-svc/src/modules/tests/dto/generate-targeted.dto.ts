import { IsOptional, IsNumber, IsIn, IsString, IsArray } from 'class-validator';
import { Type } from 'class-transformer';

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;

export class GenerateTargetedDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  topicId?: number;

  @IsOptional()
  // format: dạng câu Listening (question_formats.id), Part 1–4: câu lẻ Part 1/2 đúng dạng, hoặc trọn nhóm Part 3/4 có câu đúng dạng
  @IsIn(['grammar', 'vocab', 'part', 'format'])
  topicType?: string;

  @IsOptional()
  @IsString()
  topicName?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  limit?: number;

  // MỚI (N): ưu tiên câu đúng độ khó, thiếu thì bù độ khó lân cận.
  @IsOptional()
  @IsIn(DIFFICULTIES)
  difficulty?: (typeof DIFFICULTIES)[number];

  // MỚI (N): bỏ qua câu vừa làm (vd. đã luyện trong 24h qua).
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  excludeQuestionIds?: string[];
}
