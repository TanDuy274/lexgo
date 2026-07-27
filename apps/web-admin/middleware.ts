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

  // Authenticated ONLY IF they have a token AND they are NOT known to be a regular client
  const isAuthenticated = (accessToken || hasRefreshToken) && !isKnownClient;

  if (pathname === "/login") {
    if (isAuthenticated) {
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  if (!isAuthenticated) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    // If they were a known client trying to access admin, clear their cookies maybe?
    // We can't easily clear cookies on redirect from middleware without setting headers,
    // but just redirecting to login is enough. They will see the login page.
    return NextResponse.redirect(url);
  }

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
