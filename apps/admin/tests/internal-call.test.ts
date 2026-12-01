import assert from "node:assert/strict";
import { test } from "node:test";
import { isInternalCall, requireInternalCall } from "../src/lib/internal-call";

const secret = "isolated-test-secret-0123456789abcdef";

function request(marker: string, suppliedSecret: string) {
  return new Request("http://127.0.0.1:3002/api/internal/enroll/lookup", {
    headers: { "x-pollify-internal": marker, "x-pollify-internal-secret": suppliedSecret },
  });
}

test("enrollment authorization requires the trusted listener marker and a configured matching secret", (t) => {
  const previous = process.env.ENROLLMENT_SHARED_SECRET;
  t.after(() => {
    if (previous === undefined) delete process.env.ENROLLMENT_SHARED_SECRET;
    else process.env.ENROLLMENT_SHARED_SECRET = previous;
  });
  process.env.ENROLLMENT_SHARED_SECRET = secret;
  assert.doesNotThrow(() => requireInternalCall(request("1", secret)));
  for (const denied of [request("0", secret), request("1", ""), request("1", "x".repeat(secret.length))]) {
    assert.equal(isInternalCall(denied), false);
    assert.throws(() => requireInternalCall(denied), { status: 404, code: "NOT_FOUND" });
  }
  process.env.ENROLLMENT_SHARED_SECRET = "short";
  assert.equal(isInternalCall(request("1", "short")), false);
});
