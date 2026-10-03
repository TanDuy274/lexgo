import type { ContentSource, PartCode, ReviewStatus } from "@/lib/content";

export type TestType = "full_test" | "mini_test" | "part_practice";
export type TestStatus = "draft" | "published" | "archived";

export const TEST_TYPE_LABELS: Record<TestType, string> = {
  full_test: "Full test",
  mini_test: "Mini test",
  part_practice: "Luyện theo Part",
};

/** Tên loại đề hiển thị (danh sách đề, trình dựng đề): Mini tách theo kỹ năng, khớp form tạo đề */
export function testKindLabel(t: { type: TestType; skill?: string | null }) {
  if (t.type === "mini_test")
    return t.skill === "listening" ? "Mini Nghe" : t.skill === "reading" ? "Mini Đọc" : "Mini Nghe + Đọc";
  return TEST_TYPE_LABELS[t.type] ?? t.type;
}

export const TEST_STATUS: Record<TestStatus, { label: string; dot: string }> = {
  draft: { label: "Nháp", dot: "bg-muted-foreground" },
  published: { label: "Đã publish", dot: "bg-success" },
  archived: { label: "Lưu trữ", dot: "bg-border" },
};

export type PartTarget = { questions?: number; groups?: number };
export type Blueprint = { parts: Partial<Record<PartCode, PartTarget>> };

/** Một mục trong đề: câu lẻ hoặc cả nhóm câu (GET /tests/:id/builder) */
export type BuilderItem = {
  kind: "question" | "group";
  id: string;
  code: string | null;
  source: ContentSource;
  questionIds: string[];
  size: number;
  documents: number | null;
  speakerCount: number | null;
  label: string | null;
  formats: string[];
  status: ReviewStatus;
  missingAudio: boolean;
};

export type PartProgress = {
  code: PartCode;
  unit: "question" | "group";
  target: PartTarget;
  current: { questions: number; groups: number };
  items: BuilderItem[];
};

export type BuilderData = {
  test: {
    id: string;
    title: string;
    type: TestType;
    skill: string | null;
    status: TestStatus;
    durationMinutes: number | null;
    blueprint: Blueprint | null;
    totalQuestions: number;
  };
  parts: PartProgress[];
  blocking: string[];
  warnings: string[];
  /** Phần còn thiếu so với khung, tách sẵn thành lô sinh (content-svc test-shortage.ts) */
  missing?: MissingLot[];
};

export type MissingLot = {
  part: PartCode;
  /** Số câu (Part câu lẻ) hoặc số nhóm */
  units: number;
  graphic?: boolean;
  p7Format?: "single" | "double" | "triple";
  questionsPerGroup?: number;
};

/** Khung Full test (docs/chuan_de_toeic_lr.md §2), dùng hiện gợi ý trên form tạo đề */
export const FULL_TEST_TARGETS: Record<PartCode, PartTarget> = {
  P1: { questions: 6 },
  P2: { questions: 25 },
  P3: { questions: 39, groups: 13 },
  P4: { questions: 30, groups: 10 },
  P5: { questions: 30 },
  P6: { questions: 16, groups: 4 },
  P7: { questions: 54, groups: 15 },
};

/** Mục đã đủ chỉ tiêu chưa (theo nhóm với Part nhóm câu, theo câu với câu lẻ) */
export function partFilled(p: PartProgress) {
  if (p.unit === "group" && p.target.groups != null) return p.current.groups >= p.target.groups;
  if (p.target.questions != null) return p.current.questions >= p.target.questions;
  return p.current.questions > 0;
}

const LISTENING_PARTS: PartCode[] = ["P1", "P2", "P3", "P4"];

/**
 * Kho câu mà đề yêu cầu, cùng quy tắc với content-svc `tests/question-pool.ts`: đề đo năng lực (Full test,
 * Mini test có cả Part nghe lẫn đọc) dùng kho đề; còn lại dùng kho luyện.
 */
export function requiredPool(test: Pick<BuilderData["test"], "type" | "skill" | "blueprint">): "exam" | "practice" {
  if (test.type === "full_test") return "exam";
  if (test.type !== "mini_test") return "practice";
  const parts = Object.keys(test.blueprint?.parts ?? {}) as PartCode[];
  if (parts.length) {
    const listening = parts.some((c) => LISTENING_PARTS.includes(c));
    const reading = parts.some((c) => !LISTENING_PARTS.includes(c));
    return listening && reading ? "exam" : "practice";
  }
  return test.skill === "mixed" ? "exam" : "practice";
}
