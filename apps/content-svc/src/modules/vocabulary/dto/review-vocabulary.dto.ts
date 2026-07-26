import { IsIn } from 'class-validator';

export class ReviewVocabularyDto {
  @IsIn(['approved', 'rejected'])
  status: 'approved' | 'rejected';
}
