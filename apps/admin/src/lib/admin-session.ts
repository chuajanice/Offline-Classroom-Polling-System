// Request-scoped ADMINISTRATOR session helpers. The administrator's identity
// comes ONLY from the server-side session looked up here. Never read an
// administrator id from a request body, query string or URL.
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextResponse } from "next/server";
import { AppError } from "./errors";
import {
  ADMIN_SESSION_COOKIE_NAME,
  adminSessionCookieOptions,
  isHttpsRequest,
} from "./security";
import { getAdminBySessionToken, type AdminPublic } from "../services/admin-auth.service";

export function setAdminSessionCookie(response: NextResponse, request: Request, token: string, expiresAt: Date): void {
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  response.cookies.set(
    ADMIN_SESSION_COOKIE_NAME,
    token,
    adminSessionCookieOptions(isHttpsRequest(request.url, request.headers), maxAge),
  );
}

export function clearAdminSessionCookie(response: NextResponse, request: Request): void {
  response.cookies.set(
    ADMIN_SESSION_COOKIE_NAME,
    "",
    adminSessionCookieOptions(isHttpsRequest(request.url, request.headers), 0),
  );
}

/** The raw admin session token from the request cookie, if any. */
export async function readAdminSessionToken(): Promise<string | undefined> {
  return (await cookies()).get(ADMIN_SESSION_COOKIE_NAME)?.value;
}

/** The logged-in administrator, or null. Memoised per request so layout and page share one lookup. */
export const getCurrentAdmin = cache(async (): Promise<AdminPublic | null> => {
  return getAdminBySessionToken(await readAdminSessionToken());
});

/** For admin pages and layouts: send visitors without a valid session to the login page. */
export async function requireAdmin(): Promise<AdminPublic> {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");
  return admin;
}

/** For admin API routes: respond 401 instead of redirecting. */
export async function requireAdminApi(): Promise<AdminPublic> {
  const admin = await getCurrentAdmin();
  if (!admin) throw new AppError(401, "UNAUTHENTICATED", "You must be signed in as an administrator to do this.");
  return admin;
}
