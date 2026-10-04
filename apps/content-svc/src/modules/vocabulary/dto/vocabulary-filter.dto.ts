import { IsOptional, IsNumber, IsIn, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { ALL_LEVELS } from './create-vocabulary.dto';

export class VocabularyFilterDto extends PaginationDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  topicId?: number;

  @IsOptional()
  @IsIn(ALL_LEVELS)
  difficulty?: string;

  @IsOptional()
  @IsString()
  partOfSpeech?: string;

  @IsOptional()
  @IsIn(['pending', 'approved', 'rejected'])
  reviewStatus?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  language?: string;

  @IsOptional()
  @IsString()
  missingAudio?: string;

  /** Admin: example = thiếu câu ví dụ, sets = chưa nằm trong bộ nào */
  @IsOptional()
  @IsIn(['example', 'sets'])
  missing?: 'example' | 'sets';

  /** Admin: hard = từ học viên hay quên nhất (tỉ lệ sai cao) trước */
  @IsOptional()
  @IsIn(['word', 'hard'])
  sort?: 'word' | 'hard';
}
