// Next.js 16 "proxy" (formerly middleware). It only redirects for user
// experience: a visitor with no admin cookie is sent to the login page. It does
// NOT decide who is an administrator. Every admin page and API route still
// verifies the session on the server (see src/lib/admin-session.ts).
import { NextResponse, type NextRequest } from "next/server";

const ADMIN_COOKIE = "admin_session";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/") {
    return NextResponse.redirect(new URL("/admin/dashboard", request.url));
  }

  const isPanelPage =
    pathname.startsWith("/admin/") &&
    pathname !== "/admin/login" &&
    pathname !== "/admin/register";
  if (isPanelPage && !request.cookies.get(ADMIN_COOKIE)) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/admin/:path*"],
};
