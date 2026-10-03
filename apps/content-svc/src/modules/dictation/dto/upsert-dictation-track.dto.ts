import {
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import type { DictationSegment } from '../entities/dictation-track.entity';

/** Body PUT /internal/dictation/tracks — đúng một trong questionId / passageId */
export class UpsertDictationTrackDto {
  @IsOptional()
  @IsUUID()
  questionId?: string;

  @IsOptional()
  @IsUUID()
  passageId?: string;

  @IsInt()
  @Min(1)
  @Max(4)
  partId!: number;

  @IsString()
  audioUrl!: string;

  @IsNumber()
  duration!: number;

  @IsArray()
  segments!: DictationSegment[];

  @IsArray()
  peaks!: number[];
}
