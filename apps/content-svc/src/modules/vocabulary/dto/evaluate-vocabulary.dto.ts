import { IsIn, IsOptional, IsUUID } from 'class-validator';

/**
 * again / hard / good / easy: người học tự chấm sau khi lật thẻ. known ('Tôi đã biết từ này'): chỉ cho thẻ mới
 * (chưa có tiến độ), hẹn ôn lại sau KNOWN_INTERVAL_DAYS ngày; từ đã có tiến độ thì tính như easy.
 */
export const SRS_QUALITIES = [
  'again',
  'hard',
  'good',
  'easy',
  'known',
] as const;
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
