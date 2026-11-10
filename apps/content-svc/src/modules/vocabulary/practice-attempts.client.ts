import { Logger } from '@nestjs/common';
import { internalSecret } from '../../common/internal-call';

const PRACTICE_SVC_URL =
  process.env.PRACTICE_SVC_URL ?? 'http://practice-svc:3003';
const logger = new Logger('PracticeAttemptsClient');

/**
 * Đề mà học viên đã nộp bài (practice-svc, endpoint nội bộ). Dùng để mở bộ từ vựng của đề đo:
 * chỉ học viên đã làm đề mới học từ của đề (tránh lộ đề).
 * Không gọi được (lỗi mạng, endpoint chưa có) → coi như chưa làm, bộ vẫn khoá.
 */
export async function completedTests(
  userId: string | undefined,
  testIds: string[],
): Promise<Set<string>> {
  const ids = [...new Set(testIds.filter(Boolean))];
  if (!userId || ids.length === 0) return new Set();
  try {
    const url = `${PRACTICE_SVC_URL}/attempts/internal/user/${userId}/completed-tests?testIds=${ids.join(',')}`;
    const res = await fetch(url, {
      headers: {
        'x-internal-secret': internalSecret(),
      },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) {
      logger.warn(`completed-tests ${res.status}: bộ từ của đề đo giữ khoá`);
      return new Set();
    }
    const data = (await res.json()) as { completed?: string[] };
    return new Set(data.completed ?? []);
  } catch (e) {
    logger.warn(
      `Không gọi được practice-svc (${(e as Error).message}): bộ từ của đề đo giữ khoá`,
    );
    return new Set();
  }
}
