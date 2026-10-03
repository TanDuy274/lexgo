import { IsIn, IsInt, IsUUID, Min } from 'class-validator';
import type { DictationResult } from '../entities/dictation-progress.entity';

/** Body PUT /dictation/progress — học viên xong một câu */
export class RecordDictationProgressDto {
  @IsUUID()
  trackId!: string;

  @IsInt()
  @Min(0)
  segmentIndex!: number;

  @IsIn(['correct', 'checked', 'revealed'])
  result!: DictationResult;
}
