import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/** POST /questions/internal/similar — kiểm trùng câu AI sinh (ai-svc) */
export class SimilarQuestionsDto {
  @IsArray()
  @IsNumber({}, { each: true })
  @ArrayMinSize(1536)
  @ArrayMaxSize(1536)
  vector: number[];

  @IsOptional()
  @IsInt()
  partId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  limit?: number;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  excludeIds?: string[];
}

export class QuestionEmbeddingDto {
  @IsUUID()
  id: string;

  @IsArray()
  @IsNumber({}, { each: true })
  @ArrayMinSize(1536)
  @ArrayMaxSize(1536)
  embedding: number[];
}

/** PATCH /questions/internal/embeddings — ghi embedding cho câu cũ (backfill) */
export class SetEmbeddingsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuestionEmbeddingDto)
  @ArrayMaxSize(100)
  items: QuestionEmbeddingDto[];
}
