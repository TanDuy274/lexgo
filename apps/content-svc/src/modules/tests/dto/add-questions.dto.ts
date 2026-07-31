import { IsArray, IsUUID, ArrayMinSize } from 'class-validator';

export class AddQuestionsDto {
  /** Danh sách UUID câu hỏi cần thêm vào đề thi. Tối thiểu 1 câu. */
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('all', { each: true })
  questionIds: string[];
}
