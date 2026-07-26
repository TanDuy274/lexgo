export class ApiError extends Error {
  public status: number;
  public data: any;

  constructor(status: number, data: any, message?: string) {
    super(message || "API Error");
    this.status = status;
    this.data = data;
  }
}

let isRefreshing = false;
let refreshSubscribers: ((success: boolean) => void)[] = [];

const subscribeTokenRefresh = (cb: (success: boolean) => void) => {
  refreshSubscribers.push(cb);
};

const onRefreshed = (success: boolean) => {
  refreshSubscribers.forEach((cb) => cb(success));
  refreshSubscribers = [];
};

/**
 * Hàm gọi API thay thế cho fetch.
 * Tự động chặn lỗi 401 và gọi refresh token nếu cần.
 */
export async function apiFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const reqInit = { ...init };

  // Set default Content-Type to application/json if not set
  const headers = new Headers(reqInit.headers || {});
  if (
    !headers.has("Content-Type") &&
    reqInit.method !== "GET" &&
    !(reqInit.body instanceof FormData)
  ) {
    headers.set("Content-Type", "application/json");
  }
  reqInit.headers = headers;

  let res = await fetch(input, reqInit);

  // Xử lý lỗi 401: Token hết hạn hoặc không hợp lệ
  if (
    res.status === 401 &&
    !input.toString().includes("/api/auth/refresh") &&
    !input.toString().includes("/api/auth/login")
  ) {
    let refreshPromise;

    if (!isRefreshing) {
      isRefreshing = true;
      refreshPromise = (async () => {
        try {
          const refreshRes = await fetch("/api/auth/refresh", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
          });

          if (refreshRes.ok) {
            isRefreshing = false;
            onRefreshed(true);
            return true;
          } else {
            isRefreshing = false;
            onRefreshed(false);
            if (typeof window !== "undefined") {
              window.dispatchEvent(new Event("auth:logout"));
            }
            return false;
          }
        } catch (err) {
          isRefreshing = false;
          onRefreshed(false);
          if (typeof window !== "undefined") {
            window.dispatchEvent(new Event("auth:logout"));
          }
          return false;
        }
      })();
    } else {
      // Nếu đang refresh rồi thì chỉ cần vào hàng đợi
      refreshPromise = new Promise<boolean>((resolve) => {
        subscribeTokenRefresh(resolve);
      });
    }

    const refreshSuccess = await refreshPromise;

    if (refreshSuccess) {
      // Nếu refresh thành công, gọi lại API ban đầu
      res = await fetch(input, reqInit);
    }
  }

  return res;
}
