import { IsOptional, IsNumber, IsIn, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class TestFilterDto extends PaginationDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  examId?: number;

  @IsOptional()
  @IsIn(['full_test', 'mini_test', 'part_practice'])
  type?: string;

  @IsOptional()
  @IsIn(['draft', 'published', 'archived'])
  status?: string;

  @IsOptional()
  @IsString()
  search?: string;
}
