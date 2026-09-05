import { IsIn, IsOptional, IsString } from 'class-validator';

export class ReviewQuestionDto {
  @IsIn(['pending', 'approved', 'rejected'])
  status: 'pending' | 'approved' | 'rejected';

  /** Lý do từ chối (nên có khi status = rejected) */
  @IsOptional()
  @IsString()
  reason?: string;
}
