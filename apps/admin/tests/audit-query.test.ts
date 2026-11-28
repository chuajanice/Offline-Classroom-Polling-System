import { test } from "node:test";
import assert from "node:assert/strict";
import { auditLogQuerySchema } from "../src/lib/validation";

test("empty filters are accepted and default to page 1 with no filters", () => {
  const q = auditLogQuerySchema.parse({});
  assert.deepEqual(q, { action: "", from: "", to: "", page: 1 });
});

test("a valid event name and date range are accepted", () => {
  const q = auditLogQuerySchema.parse({ action: "INSTRUCTOR_DEACTIVATED", from: "2026-11-01", to: "2026-11-30" });
  assert.equal(q.action, "INSTRUCTOR_DEACTIVATED");
});

test("malformed dates are rejected", () => {
  assert.throws(() => auditLogQuerySchema.parse({ from: "27/11/2026" }));
  assert.throws(() => auditLogQuerySchema.parse({ to: "2026-13-99x" }));
});

test("the end date must not be before the start date", () => {
  assert.throws(() => auditLogQuerySchema.parse({ from: "2026-11-30", to: "2026-11-01" }));
});

test("event names must be upper-case codes, not arbitrary text", () => {
  assert.throws(() => auditLogQuerySchema.parse({ action: "'; DROP TABLE audit_logs; --" }));
  assert.throws(() => auditLogQuerySchema.parse({ action: "login" }));
});
