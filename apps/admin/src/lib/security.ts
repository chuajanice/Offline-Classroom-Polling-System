// Security primitives for ADMINISTRATOR sessions. Kept separate from the
// instructor security module on purpose: different cookie, different lifetime,
// different table. Pure and framework-free so it can be unit-tested.
import { createHash, randomBytes } from "node:crypto";

export const ADMIN_SESSION_COOKIE_NAME = "admin_session";

/** Administrator sessions are shorter than instructor sessions (4 hours). */
export const ADMIN_SESSION_TTL_MS = 4 * 60 * 60 * 1000;

/** An administrator session also ends after this long without any request. */
export const ADMIN_IDLE_TIMEOUT_MS = 30 * 60 * 1000;

/** Pure decision used by the session lookup, so it can be unit-tested. */
export function isIdleExpired(lastUsedAt: Date, now: Date): boolean {
  return now.getTime() - lastUsedAt.getTime() > ADMIN_IDLE_TIMEOUT_MS;
}

/** Refresh lastUsedAt at most this often, to avoid a database write on every request. */
export const ADMIN_LAST_USED_REFRESH_MS = 5 * 60 * 1000;

/** 256 bits from the OS CSPRNG, URL/cookie-safe. This is the value in the cookie. */
export function generateAdminSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Only this SHA-256 hash is stored in the database, never the token itself. */
export function hashAdminSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

type HeaderReader = { get(name: string): string | null };

function hostOf(urlLike: string): string | null {
  try {
    return new URL(urlLike).host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * CSRF defence for cookie-authenticated, state-changing requests: the Origin
 * (or Referer) must name the same host the request was sent to. Requests with
 * neither header are rejected, because real browsers always send one.
 */
export function isSameOrigin(headers: HeaderReader): boolean {
  const host = headers.get("host")?.toLowerCase();
  if (!host) return false;

  const origin = headers.get("origin");
  if (origin !== null) return hostOf(origin) === host;

  const referer = headers.get("referer");
  if (referer) return hostOf(referer) === host;

  return false;
}

/** Secure cookies whenever the admin site is served over HTTPS. */
export function isHttpsRequest(url: string, headers: HeaderReader): boolean {
  try {
    if (new URL(url).protocol === "https:") return true;
  } catch {
    // fall through to the proxy header
  }
  const forwarded = headers.get("x-forwarded-proto");
  return forwarded?.split(",")[0]?.trim().toLowerCase() === "https";
}

export function adminSessionCookieOptions(secure: boolean, maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}
