import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

function parseJwt(token: string) {
  try {
    const base64Url = token.split(".")[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join(""),
    );
    return JSON.parse(jsonPayload);
  } catch (e) {
    return null;
  }
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  const accessToken = request.cookies.get("access_token")?.value;
  const hasRefreshToken = request.cookies.has("refresh_token");

  let hasAdminRole = false;
  let isKnownClient = false;

  if (accessToken) {
    const payload = parseJwt(accessToken);
    if (payload && payload.roles) {
      if (
        payload.roles.includes("admin") ||
        payload.roles.includes("content_manager")
      ) {
        hasAdminRole = true;
      } else {
        isKnownClient = true;
      }
    }
  }

  // Nếu có access_token nhưng lại là user bình thường (không phải admin), đá ra trang login
  if (accessToken && isKnownClient) {
    if (pathname !== "/login") {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      return NextResponse.redirect(url);
    }
  }

  // Nếu đang ở trang login và có access_token hợp lệ (admin), redirect vào dashboard
  if (pathname === "/login") {
    if (accessToken && !isKnownClient) {
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  // BỎ QUA check !isAuthenticated chặn đứng ở đây.
  // Vì middleware không đọc được cookie refresh_token (do path=/api/auth/refresh).
  // Thay vào đó, cho phép đi tiếp. Nếu thực sự chưa đăng nhập, Client component gọi API 
  // sẽ bị 401, tự động gọi refresh. Nếu refresh thất bại, fetchApi sẽ redirect ra /login.
  
  return NextResponse.next();
}

// Config to specify which routes this middleware runs on
export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    "/((?!api|_next/static|_next/image|favicon.ico).*)",
  ],
};
