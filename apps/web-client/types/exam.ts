import type { HeadingInfo } from "@/lib/group-heading";
export type QuestionData = {
  id: string;
  n: number;
  content: string;
  translation?: string;
  options: { id?: string; k: string; t: string; translation?: string }[];
  /** Nhãn đáp án đúng; học viên không nhận từ API đề thi, trang lấy qua /questions/answer-key khi cần hiện */
  correct?: string;
  explanation?: string;
  aiExplanation?: string;
  /** Xem lại bài: câu đã sửa sau khi làm → đang hiện phiên bản lúc làm (FR-15) */
  revisedVersion?: number;
};

export type QuestionGroup = {
  id: string;
  part: string;
  partCode: string;
  section: "L" | "R";
  /** Đoạn văn Part 6/7 (Markdown; chỗ trống `{{k}}` đổi thành số câu khi hiển thị) */
  passageContent?: string;
  passageTranslation?: string;
  /** Transcript bài nghe Part 3/4: chỉ hiện sau khi làm xong nhóm */
  transcript?: string;
  /** Để ghép câu dẫn "Questions X–Y refer to the following …" (lib/group-heading.ts) */
  heading?: HeadingInfo;
  imageUrl?: string;
  /** Ghi công ảnh kho ảnh (Unsplash, Part 1): bắt buộc hiện cùng ảnh theo điều khoản Unsplash API */
  imageCredit?: { name: string; profileUrl: string; sourceUrl: string } | null;
  audioUrl?: string;
  topic: string;
  directionText?: string;
  directionAudioUrl?: string;
  exampleImageUrl?: string;
  exampleExplanation?: string;
  questions: QuestionData[];
};
