import { toast } from "sonner";

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost';

let isRefreshing = false;
let refreshSubscribers: ((success: boolean) => void)[] = [];

const subscribeTokenRefresh = (cb: (success: boolean) => void) => {
  refreshSubscribers.push(cb);
};

const onRefreshed = (success: boolean) => {
  refreshSubscribers.forEach((cb) => cb(success));
  refreshSubscribers = [];
};

/** Lỗi API; `issues` là danh sách lý do backend trả kèm (vd. câu hỏi chưa đủ điều kiện duyệt). */
export class ApiError extends Error {
  constructor(message: string, public status: number, public issues: string[] = []) {
    super(message);
  }
}

/** Thông báo chung khi dịch vụ AI tạm dừng: phần soạn tay vẫn dùng được */
export const AI_DOWN_MESSAGE = 'Dịch vụ AI đang tạm dừng. Phần soạn tay vẫn dùng bình thường; thử lại sau.';

/** `silent: true` thì không hiện toast khi lỗi (dùng cho thao tác hàng loạt, tự gom lỗi). */
export async function fetchApi(
  endpoint: string,
  options: RequestInit & { silent?: boolean } = {},
): Promise<any> {
  const { silent, ...init } = options;
  options = init;
  const url = `${API_URL}${endpoint}`;

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.method !== 'GET' && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('x-admin-request', 'true');

  const config: RequestInit = {
    ...options,
    headers,
    credentials: 'include',
  };

  let response: Response;
  try {
    response = await fetch(url, config);
  } catch {
    // Mất mạng / gateway không phản hồi: fetch ném TypeError, trước đây không có thông báo nào
    const msg = endpoint.startsWith('/ai-svc') ? AI_DOWN_MESSAGE : 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
    if (!silent) toast.error(msg);
    throw new ApiError(msg, 0);
  }

  if (response.status === 401 && endpoint !== '/auth/login' && endpoint !== '/auth/refresh') {
    let refreshPromise;

    if (!isRefreshing) {
      isRefreshing = true;
      refreshPromise = (async () => {
        try {
          // Cookie refresh_token được set với path=/api/auth/refresh.
          // Để trình duyệt chịu gửi cookie, URL bắt buộc phải có path là /api/auth/refresh.
          let refreshUrl = `${API_URL}/auth/refresh`;
          if (!refreshUrl.includes('/api/auth/refresh')) {
            if (refreshUrl.startsWith('http')) {
              const urlObj = new URL(refreshUrl);
              urlObj.pathname = '/api/auth/refresh';
              refreshUrl = urlObj.toString();
            } else {
              refreshUrl = '/api/auth/refresh';
            }
          }

          const refreshRes = await fetch(refreshUrl, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
          });

          if (refreshRes.ok) {
            isRefreshing = false;
            onRefreshed(true);
            return true;
          } else {
            isRefreshing = false;
            onRefreshed(false);
            if (typeof window !== 'undefined') {
              window.location.href = '/admin/login';
            }
            return false;
          }
        } catch (err) {
          isRefreshing = false;
          onRefreshed(false);
          if (typeof window !== 'undefined') {
            window.location.href = '/admin/login';
          }
          return false;
        }
      })();
    } else {
      refreshPromise = new Promise<boolean>((resolve) => {
        subscribeTokenRefresh(resolve);
      });
    }

    const refreshSuccess = await refreshPromise;

    if (refreshSuccess) {
      // Retry original request
      response = await fetch(url, config);
    } else {
      // Return a never-resolving promise to pause execution while the browser redirects,
      // preventing React/Next.js from catching and throwing dev overlays.
      return new Promise(() => {});
    }
  }

  if (!response.ok) {
    let errorMessage = 'An error occurred';
    let issues: string[] = [];
    // ai-svc tắt: Traefik trả 404 "page not found" (chữ thường, không phải JSON) hoặc 502/503/504
    const aiDown =
      endpoint.startsWith('/ai-svc') &&
      ([502, 503, 504].includes(response.status) ||
        (response.status === 404 && !(response.headers.get('content-type') ?? '').includes('json')));
    try {
      if (aiDown) throw new Error('ai-down');
      const errorData = await response.json();
      if (Array.isArray(errorData.issues)) issues = errorData.issues;
      if (errorData.detail) {
        if (typeof errorData.detail === 'string') {
          errorMessage = errorData.detail;
        } else if (Array.isArray(errorData.detail)) {
          errorMessage = errorData.detail.map((e: any) => `${e.loc?.join('.')} ${e.msg}`).join(', ');
        }
      } else {
        errorMessage = errorData.message || errorMessage;
      }
    } catch {
      errorMessage = aiDown ? AI_DOWN_MESSAGE : response.statusText;
    }
    
    // Only show toast if it's not a 401 (which redirects to login usually)
    if (response.status !== 401 && !silent) {
      toast.error(issues.length ? `${errorMessage} ${issues.join(' ')}` : errorMessage);
    }

    throw new ApiError(errorMessage, response.status, issues);
  }

  // Handle empty responses
  const text = await response.text();
  return text ? JSON.parse(text) : {};
}
