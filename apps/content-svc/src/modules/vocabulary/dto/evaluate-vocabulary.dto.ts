import { IsIn, IsOptional, IsUUID } from 'class-validator';

export const SRS_QUALITIES = ['again', 'hard', 'good', 'easy'] as const;
export type SrsQuality = (typeof SRS_QUALITIES)[number];

export const STUDY_MODES = ['flashcard', 'quiz', 'typing'] as const;
export type StudyMode = (typeof STUDY_MODES)[number];

export class EvaluateVocabularyDto {
  @IsUUID()
  vocabularyId!: string;

  @IsIn(SRS_QUALITIES)
  quality!: SrsQuality;

  /**
   * flashcard: người học tự chấm. quiz / typing: hệ thống chấm (đúng = good, sai = again); trả lời
   * đúng một từ chưa đến hạn chỉ cộng lượt đúng, không đẩy lịch ôn.
   */
  @IsOptional()
  @IsIn(STUDY_MODES)
  mode?: StudyMode;
}
