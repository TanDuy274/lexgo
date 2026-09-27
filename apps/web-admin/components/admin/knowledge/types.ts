// Kho tri thức RAG (content-svc /internal/knowledge-base)

export type KbKind = "grammar" | "strategy" | "vocabulary" | "tip";
export type KbStatus = "draft" | "published";

export type KbEntry = {
  id: string;
  slug: string | null;
  title: string;
  kind: KbKind;
  parts: number[];
  grammarTopicCode: string | null;
  formatCode: string | null;
  content: string;
  examples: string | null;
  keywords: string | null;
  status: KbStatus;
  embeddingModel: string | null;
  updatedAt: string;
};

export type KbCoverage = {
  byTopic: { code: string; name: string; published: number; draft: number }[];
  byFormat: { code: string; name: string; published: number; draft: number }[];
  byPart: { part: number; published: number; draft: number }[];
  embeddingModels: { model: string | null; n: number }[];
};

export type KbHit = {
  id: string;
  title: string;
  kind: KbKind;
  parts: number[];
  distance: number;
  /** Có được đưa vào prompt theo luật hiện hành không */
  used: boolean;
  /** Lý do được dùng: cùng chủ đề với câu hỏi, hoặc đủ giống về nội dung */
  matchedBy?: "topic" | "vector" | null;
};

export const KB_KIND_LABEL: Record<KbKind, string> = {
  grammar: "Ngữ pháp",
  strategy: "Chiến thuật",
  vocabulary: "Từ vựng",
  tip: "Mẹo",
};

export const KB_BASE = "/content-svc/internal/knowledge-base";
