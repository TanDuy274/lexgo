import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class StudyQueryDto {
  @IsUUID()
  setId!: string;

  /** Số từ mới tối đa trong một phiên (từ đến hạn ôn luôn được lấy hết) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  newLimit?: number = 20;
}
