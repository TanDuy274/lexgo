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
  // speakers: hội thoại Part 3 có từ `topicId` người nói trở lên (trang Luyện tập Listening, Part 3: hội thoại 3 người)
  @IsIn(['grammar', 'vocab', 'part', 'format', 'speakers'])
  topicType?: string;

  // Chỉ với topicType=format: giới hạn trong 1 Part (Part 3 và 4 dùng chung dạng câu, trang Luyện tập tách theo Part)
  @IsOptional()
  @IsIn(['P1', 'P2', 'P3', 'P4'])
  partCode?: string;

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
