/**
 * Gọi API nội bộ của content-svc (docs/api-contracts/content-internal.md). practice-svc không đọc
 * schema content_svc: dữ liệu câu hỏi (đáp án, Part, chủ đề, kho) lấy qua đây lúc chấm bài và
 * lưu kèm vào attempt_answers, báo cáo / dashboard chỉ đọc bảng của practice-svc.
 */
import { Logger } from '@nestjs/common';
import { internalSecret } from '../internal-call';

const CONTENT_SVC_URL =
  process.env.CONTENT_SVC_URL ?? 'http://content-svc:3002';
const TIMEOUT_MS = 5000;
const logger = new Logger('ContentSvcClient');

export type GradingQuestion = {
  part: number | null;
  skill: 'listening' | 'reading' | null;
  pool: 'exam' | 'practice';
  difficulty: string | null;
  grammarTopicIds: number[];
  vocabTopicId: number | null;
  vocabTopicIds: number[];
  /** Dạng câu (question_formats); content-svc cũ chưa trả thì undefined */
  formatIds?: number[];
  revisionId: string | null;
  /** null: câu chưa có đáp án → không chấm */
  correctLabel: string | null;
  choiceLabels: Record<string, string>;
};

export type GradingData = {
  test: {
    id: string;
    examId: number | null;
    partCounts: { part: number; skill: string; n: number }[];
  } | null;
  questions: Record<string, GradingQuestion>;
};

/** content-svc trả lỗi (status = mã HTTP) hoặc không gọi được (status = 0) */
export class ContentSvcError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

function headers() {
  return {
    'Content-Type': 'application/json',
    'x-internal-secret': internalSecret(),
  };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let lastError: unknown;
  // Thử lại một lần khi lỗi mạng / 5xx (content-svc vừa khởi động lại); 4xx thì báo ngay
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${CONTENT_SVC_URL}${path}`, {
        ...init,
        headers: headers(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) return (await res.json()) as T;
      lastError = new ContentSvcError(
        `content-svc ${path} trả ${res.status}`,
        res.status,
      );
      if (res.status < 500) break;
    } catch (e) {
      lastError = new ContentSvcError(
        `Không gọi được content-svc ${path}: ${(e as Error).message}`,
        0,
      );
    }
  }
  throw lastError;
}

/** Dữ liệu chấm bài: ném ContentSvcError nếu không lấy được (người gọi quyết định báo lỗi gì) */
export function fetchGrading(
  testId: string | null | undefined,
  questionIds: string[],
): Promise<GradingData> {
  return request<GradingData>('/internal/grading', {
    method: 'POST',
    body: JSON.stringify({
      ...(testId ? { testId } : {}),
      questionIds: [...new Set(questionIds)],
    }),
  });
}

/** Tóm tắt học từ của học viên (dashboard). Lỗi → null, dashboard hiện 0 thay vì hỏng cả trang */
export async function fetchVocabularySummary(
  userId: string,
): Promise<{ dueCount: number; reviewedToday: number } | null> {
  try {
    return await request(`/vocabulary/internal/users/${userId}/summary`);
  } catch (e) {
    logger.warn((e as Error).message);
    return null;
  }
}

let topicCache: { at: number; names: Map<number, string> } | null = null;

/** Tên chủ đề ngữ pháp (taxonomy công khai), nhớ 5 phút. Lỗi → map rỗng (hiện "Chủ đề N") */
export async function grammarTopicNames(): Promise<Map<number, string>> {
  if (topicCache && Date.now() - topicCache.at < 5 * 60 * 1000)
    return topicCache.names;
  try {
    const rows = await request<{ id: number; name: string }[]>(
      '/taxonomy/grammar-topics',
    );
    topicCache = {
      at: Date.now(),
      names: new Map(rows.map((r) => [r.id, r.name])),
    };
    return topicCache.names;
  } catch (e) {
    logger.warn((e as Error).message);
    return topicCache?.names ?? new Map();
  }
}
