import { IsOptional, IsNumber, IsIn, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { CEFR_LEVELS } from './create-vocabulary.dto';

export class VocabularyFilterDto extends PaginationDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  topicId?: number;

  @IsOptional()
  @IsIn(CEFR_LEVELS)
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
}
