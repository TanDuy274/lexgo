import { Type } from 'class-transformer';
import {
  IsArray,
  IsNumber,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class QuestionOrderItem {
  @IsUUID()
  questionId: string;

  /** Số thứ tự mong muốn (bắt đầu từ 1) */
  @IsNumber()
  @Min(1)
  orderNo: number;
}

export class ReorderQuestionsDto {
  /**
   * Danh sách câu hỏi kèm thứ tự mong muốn.
   * Phải truyền đầy đủ tất cả câu hỏi trong đề,
   * hệ thống sẽ cập nhật đồng thời và normalize lại order_no.
   */
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuestionOrderItem)
  orders: QuestionOrderItem[];
}
