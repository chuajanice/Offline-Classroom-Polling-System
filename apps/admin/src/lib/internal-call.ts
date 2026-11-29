// Guard for calls from the classroom app on the same computer (Phase 8b).
// A call counts as internal only when BOTH hold:
//  - it arrived on the loopback-only internal listener (server.mjs sets X-Pollify-Internal: 1
//    there, and overwrites that header on the public HTTPS port, so visitors cannot forge it);
//  - it carries the shared secret ENROLLMENT_SHARED_SECRET (at least 32 characters).
// Anything else gets 404, so the endpoints are not even visible to outsiders.
import { timingSafeEqual } from "node:crypto";
import { AppError } from "./errors";

export function isInternalCall(request: Request): boolean {
  if (request.headers.get("x-pollify-internal") !== "1") return false;
  const expected = process.env.ENROLLMENT_SHARED_SECRET ?? "";
  const provided = request.headers.get("x-pollify-internal-secret") ?? "";
  if (expected.length < 32) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function requireInternalCall(request: Request): void {
  if (!isInternalCall(request)) throw new AppError(404, "NOT_FOUND", "Not found.");
}
