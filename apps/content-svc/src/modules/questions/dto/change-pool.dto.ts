import { ArrayNotEmpty, IsArray, IsIn, IsUUID } from 'class-validator';

export class ChangePoolDto {
  /** Câu thuộc nhóm (passage) thì cả nhóm được chuyển cùng */
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('all', { each: true })
  questionIds: string[];

  @IsIn(['exam', 'practice'])
  pool: 'exam' | 'practice';
}
