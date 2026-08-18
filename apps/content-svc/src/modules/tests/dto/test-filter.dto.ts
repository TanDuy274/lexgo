import { IsOptional, IsNumber, IsIn, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { TEST_TYPES } from './create-test.dto';

export class TestFilterDto extends PaginationDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  examId?: number;

  @IsOptional()
  @IsIn(TEST_TYPES)
  type?: string;

  @IsOptional()
  @IsIn(['listening', 'reading', 'mixed'])
  skill?: string;

  @IsOptional()
  @IsIn(['draft', 'published', 'archived'])
  status?: string;

  @IsOptional()
  @IsString()
  search?: string;
}
