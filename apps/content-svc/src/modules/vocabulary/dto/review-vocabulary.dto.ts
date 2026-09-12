import { IsIn } from 'class-validator';

export class ReviewVocabularyDto {
  @IsIn(['pending', 'approved', 'rejected'])
  status: 'pending' | 'approved' | 'rejected';
}
