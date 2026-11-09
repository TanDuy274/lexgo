/**
 * Cấu hình gọi nội bộ giữa các service (header x-internal-secret).
 * Không có giá trị mặc định: thiếu INTERNAL_SECRET thì gọi đi bị từ chối và
 * InternalSecretGuard từ chối mọi request, thay vì âm thầm dùng một secret ai cũng biết.
 */
export function internalSecret(): string {
  return process.env.INTERNAL_SECRET ?? '';
}

export const AI_SVC_URL = process.env.AI_SVC_URL ?? 'http://ai-svc:8000';
export const ANALYTICS_SVC_URL =
  process.env.ANALYTICS_SVC_URL ?? 'http://analytics-svc:8000';
