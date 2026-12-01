import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_IDLE_TIMEOUT_MS,
  generateAdminSessionToken,
  hashAdminSessionToken,
  isIdleExpired,
  isSameOrigin,
} from "../src/lib/security";
import { FailedAttemptLimiter } from "../src/lib/rate-limit";

const headers = (map: Record<string, string>) => ({
  get: (name: string) => map[name.toLowerCase()] ?? null,
});

test("session tokens are long, random and never equal to their hash", () => {
  const a = generateAdminSessionToken();
  const b = generateAdminSessionToken();
  assert.notEqual(a, b);
  assert.ok(a.length >= 43, "256 bits of entropy encoded as base64url");
  assert.notEqual(hashAdminSessionToken(a), a);
  assert.match(hashAdminSessionToken(a), /^[0-9a-f]{64}$/);
});

test("same-origin check accepts the matching Origin and rejects others", () => {
  const ok = headers({ host: "192.168.1.10:3001", origin: "https://192.168.1.10:3001" });
  const cross = headers({ host: "192.168.1.10:3001", origin: "https://evil.example" });
  assert.equal(isSameOrigin(ok), true);
  assert.equal(isSameOrigin(cross), false);
});

test("same-origin check rejects requests with no Origin or Referer", () => {
  assert.equal(isSameOrigin(headers({ host: "192.168.1.10:3001" })), false);
});

test("limiter blocks after the maximum failures and unblocks after the window", () => {
  let now = 0;
  const limiter = new FailedAttemptLimiter(3, 1000, () => now);
  for (let i = 0; i < 3; i++) limiter.recordFailure("admin@pollify.local");
  assert.equal(limiter.check("admin@pollify.local").allowed, false);
  now = 1001;
  assert.equal(limiter.check("admin@pollify.local").allowed, true);
});

test("successful login resets the failure count", () => {
  const limiter = new FailedAttemptLimiter(2, 60_000, () => 0);
  limiter.recordFailure("x");
  limiter.reset("x");
  limiter.recordFailure("x");
  assert.equal(limiter.check("x").allowed, true);
});

test("an administrator session is idle-expired after 30 minutes without activity", () => {
  const last = new Date("2026-11-27T10:00:00Z");
  assert.equal(ADMIN_IDLE_TIMEOUT_MS, 30 * 60 * 1000);
  assert.equal(isIdleExpired(last, new Date(last.getTime() + 29 * 60 * 1000)), false);
  assert.equal(isIdleExpired(last, new Date(last.getTime() + 31 * 60 * 1000)), true);
});
