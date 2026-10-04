import { ArrayMaxSize, IsArray, IsOptional, IsUUID } from 'class-validator';

export class GradingRequestDto {
  /** Đề của lượt làm bài: trả kèm exam_id và số câu theo Part (quy đổi điểm Mini / làm theo phần) */
  @IsOptional()
  @IsUUID()
  testId?: string;

  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  questionIds: string[];
}

export class QuestionIdsDto {
  @IsArray()
  @ArrayMaxSize(5000)
  @IsUUID('all', { each: true })
  ids: string[];
}
