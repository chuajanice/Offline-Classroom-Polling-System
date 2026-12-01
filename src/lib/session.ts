// Request-scoped session handling: cookies in, cookies out, and the
// authorisation helpers every instructor page and API route must call.
//
// RULE: the instructor's identity comes ONLY from the server-side session
// looked up here. Never read an instructor id from a request body, query
// string or URL (section 6: "never trust instructor IDs supplied by the browser").
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextResponse } from "next/server";
import { AppError } from "./errors";
import {
  SESSION_COOKIE_NAME,
  isHttpsRequest,
  sessionCookieOptions,
} from "./security";
import { getSessionStateByToken, type PublicInstructor, type SessionState } from "../services/auth.service";

export function setSessionCookie(response: NextResponse, request: Request, token: string, expiresAt: Date): void {
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  response.cookies.set(
    SESSION_COOKIE_NAME,
    token,
    sessionCookieOptions(isHttpsRequest(request.url, request.headers), maxAge),
  );
}

export function clearSessionCookie(response: NextResponse, request: Request): void {
  response.cookies.set(
    SESSION_COOKIE_NAME,
    "",
    sessionCookieOptions(isHttpsRequest(request.url, request.headers), 0),
  );
}

/** The raw session token from the request cookie, if any. */
export async function readSessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE_NAME)?.value;
}

/** The signed-in session and whether a password change is still required. Memoised per request. */
export const getCurrentSession = cache(async (): Promise<SessionState | null> => {
  return getSessionStateByToken(await readSessionToken());
});

/** The logged-in instructor's identity, or null. Use requireInstructor() to protect a page. */
export const getCurrentInstructor = cache(async (): Promise<PublicInstructor | null> => {
  return (await getCurrentSession())?.instructor ?? null;
});

/**
 * For pages: signed-in instructors who have finished any required password
 * change. Signed out -> /login. Change still required -> /change-password.
 */
export async function requireInstructor(): Promise<PublicInstructor> {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/change-password");
  return session.instructor;
}

/**
 * For API routes: 401 when signed out, 403 when a password change is still
 * required. Every protected API route uses this, so no route can skip the rule.
 */
export async function requireInstructorApi(): Promise<PublicInstructor> {
  const session = await getCurrentSession();
  if (!session) throw new AppError(401, "UNAUTHENTICATED", "You must be logged in to do this.");
  if (session.mustChangePassword) {
    throw new AppError(
      403,
      "PASSWORD_CHANGE_REQUIRED",
      "You must change your temporary password before continuing.",
    );
  }
  return session.instructor;
}
