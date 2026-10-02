// Kiểu dữ liệu và hàm dùng chung cho các trang nội dung (Ngân hàng câu hỏi, Đề thi).

export type Topic = { id: number; name: string; code?: string };
export type Part = { id: number; code: string; name: string; skill: "listening" | "reading" };
export type ReviewStatus = "draft" | "pending" | "approved" | "rejected";
/** Nguồn nội dung: mock = dữ liệu mẫu ban đầu (dauenglish), chỉ để chạy thử */
export type ContentSource = "mock" | "ai" | "manual" | "import";

export const SOURCE_LABELS: Record<ContentSource, string> = {
  mock: "Dữ liệu mẫu",
  ai: "AI sinh",
  manual: "Soạn tay",
  import: "Nhập file",
};

/** Kho: exam = dùng cho Full test / Mini test tổng hợp (đo năng lực); practice = đề luyện, bài luyện điểm yếu */
export type QuestionPool = "exam" | "practice";

export const POOL_LABELS: Record<QuestionPool, string> = {
  exam: "Kho đề thi",
  practice: "Kho luyện tập",
};

export type BankQuestion = {
  id: string;
  content: string;
  translation?: string | null;
  audioUrl?: string | null;
  imageUrl?: string | null;
  difficulty?: "easy" | "medium" | "hard" | null;
  explanation?: string | null;
  reviewStatus: ReviewStatus;
  isAiGenerated: boolean;
  /** Mã hiển thị (P5-0031); null với câu thuộc nhóm */
  code: string | null;
  source: ContentSource;
  sourceRef?: string | null;
  pool: QuestionPool;
  part: Part;
  grammarTopics: Topic[];
  vocabTopics: Topic[];
  choices: { id: string; label: string; content: string; isCorrect?: boolean }[];
  /** Lý do chưa duyệt được (backend tính theo quy tắc Part) */
  issues: string[];
  /** Số đề đang dùng câu này */
  usage: number;
  /** Người duyệt đã chốt độ khó (bắt buộc với câu AI thuộc kho đề) */
  difficultyConfirmedAt?: string | null;
  createdBy?: string | null;
};

export type BankGroup = {
  passage: {
    id: string;
    content?: string | null;
    transcript?: string | null;
    translation?: string | null;
    audioUrl?: string | null;
    imageUrl?: string | null;
    type?: { name: string; labelEn?: string | null } | null;
    code: string | null;
    source: ContentSource;
    documents?: { type: string; content: string }[] | null;
    speakerCount?: number | null;
  };
  questions: BankQuestion[];
  reviewStatus: ReviewStatus;
  issueCount: number;
  usage: number;
};

export type Paginated<T> = {
  data: T[];
  meta: { total: number; page: number; limit: number; totalPages: number };
};

export const PART_CODES = ["P1", "P2", "P3", "P4", "P5", "P6", "P7"] as const;
export type PartCode = (typeof PART_CODES)[number];
/** Part có đơn vị là nhóm câu (đoạn văn / bài nghe) */
export const GROUP_PARTS: PartCode[] = ["P3", "P4", "P6", "P7"];

export const PART_NAMES: Record<PartCode, string> = {
  P1: "Mô tả tranh",
  P2: "Hỏi – đáp",
  P3: "Hội thoại",
  P4: "Bài nói ngắn",
  P5: "Hoàn thành câu",
  P6: "Hoàn thành đoạn văn",
  P7: "Đọc hiểu",
};

export const DIFFICULTY_LABELS: Record<string, string> = {
  easy: "Dễ",
  medium: "Vừa",
  hard: "Khó",
};

/** Bỏ markdown ảnh, thẻ HTML, dấu ** để hiện dạng chữ thường. */
export function plainText(md?: string | null) {
  return (md ?? "")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\*\*/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/** URL ảnh nhúng trong markdown (nội dung seed gắn ảnh vào content). */
export function markdownImages(md?: string | null) {
  return [...(md ?? "").matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => m[1]);
}

/** "Questions 147-148 refer to the following advertisement." → { range: "147–148", title: "advertisement" } */
export function groupHeading(content?: string | null) {
  const first = plainText(content).split("\n")[0] ?? "";
  const m = first.match(/Questions?\s+(\d+)(?:\s*[-–]\s*|\s+through\s+)(\d+)/i);
  return {
    range: m ? `${m[1]}–${m[2]}` : null,
    title: first.replace(/^Questions?.*?refers? to the following\s*/i, "").replace(/\.$/, "") || first,
  };
}

/** Tách `issues` thành nhóm hiển thị: thiếu nhãn, thiếu giải thích, lỗi cấu trúc. */
export function splitIssues(issues: string[]) {
  const labels: string[] = [];
  let explanation = false;
  const structure: string[] = [];
  // Câu AI thuộc kho đề: có độ khó (AI gán) nhưng người duyệt chưa chốt, khác với thiếu độ khó
  let confirmDifficulty = false;
  for (const i of issues) {
    if (i.startsWith("Chưa xác nhận độ khó")) confirmDifficulty = true;
    else if (i.includes("độ khó")) labels.push("Độ khó");
    else if (i.includes("chủ đề")) labels.push("Chủ đề");
    else if (i.includes("giải thích")) explanation = true;
    else structure.push(i);
  }
  return { labels, explanation, structure, confirmDifficulty };
}
