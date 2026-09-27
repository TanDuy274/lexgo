import { IsBoolean, IsOptional } from 'class-validator';
import { SaveGroupDto } from './save-group.dto';

/**
 * Bản nháp trong trình soạn gửi lên để kiểm tra (không lưu). Dùng chung khuôn với nhóm câu:
 * câu lẻ gửi 1 phần tử trong `questions` (ảnh Part 1 ở `imageUrl`).
 */
export class CheckDraftDto extends SaveGroupDto {
  /** Dữ liệu mẫu cũ: bỏ qua các quy ước ký hiệu mới ({{1}}, [1]…) */
  @IsOptional()
  @IsBoolean()
  legacy?: boolean;
}
