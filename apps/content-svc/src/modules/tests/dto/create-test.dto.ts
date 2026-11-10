import {
  IsObject,
  IsString,
  IsNumber,
  IsOptional,
  IsIn,
  IsArray,
  IsUUID,
} from 'class-validator';

/** Các giá trị hợp lệ cho loại đề thi, khớp với schema DB v4 */
export const TEST_TYPES = ['full_test', 'mini_test', 'part_practice'] as const;
export type TestType = (typeof TEST_TYPES)[number];

export class CreateTestDto {
  @IsString()
  title: string;

  /** ID của Exam (kỳ thi) — soft reference tới bảng exams */
  @IsNumber()
  examId: number;

  /**
   * Loại đề thi:
   * - `full_test`: Đề đầy đủ 7 Parts (120 phút)
   * - `mini_test`: Đề rút gọn một vài Parts
   * - `part_practice`: Luyện theo Part cụ thể
   */
  @IsIn(TEST_TYPES)
  type: TestType;

  /** Kỹ năng: listening | reading | mixed */
  @IsOptional()
  @IsIn(['listening', 'reading', 'mixed'])
  skill?: string;

  /** Thời gian làm bài tính bằng phút */
  @IsOptional()
  @IsNumber()
  durationMinutes?: number;

  /** Danh sách UUID câu hỏi muốn thêm ngay khi tạo đề (optional) */
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  questionIds?: string[];

  /** Độ khó của đề thi (optional) */
  @IsOptional()
  @IsIn(['easy', 'medium', 'hard'])
  difficulty?: string;

  /** Khung đề: { parts: { P3: { groups: 4 }, P5: { questions: 10 } } } (bỏ qua với full_test) */
  @IsOptional()
  @IsObject()
  blueprint?: {
    parts: Record<string, { questions?: number; groups?: number }>;
  };
}
