import { IsIn, IsNotEmpty, IsString } from 'class-validator';

export class EvaluateVocabularyDto {
  @IsNotEmpty()
  @IsString()
  vocabularyId!: string;

  @IsIn(['again', 'hard', 'good', 'easy'])
  quality!: 'again' | 'hard' | 'good' | 'easy';
}
