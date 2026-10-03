import { IsIn, IsOptional } from 'class-validator';

/** Body của POST /tests/:id/release */
export class ReleaseTestDto {
  /**
   * Tạo lại câu đã công bố thành đề luyện (bản nháp): `parts` = mỗi Part một đề luyện,
   * `skills` = Mini Nghe (P1–4) + Mini Đọc (P5–7). Bỏ trống = chỉ chuyển câu sang kho luyện.
   */
  @IsOptional()
  @IsIn(['parts', 'skills'])
  recreate?: 'parts' | 'skills';
}
