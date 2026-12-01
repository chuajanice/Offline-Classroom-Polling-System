import { test } from "node:test";
import assert from "node:assert/strict";
import { csvField, csvRowLine } from "../src/lib/audit-export";

test("fields containing commas, quotes or line breaks are quoted and quotes are doubled", () => {
  assert.equal(csvField("plain"), "plain");
  assert.equal(csvField("a,b"), '"a,b"');
  assert.equal(csvField('say "hi"'), '"say ""hi"""');
  assert.equal(csvField("line\nbreak"), '"line\nbreak"');
  assert.equal(csvField(null), "");
});

test("a row has one field per column and ends with a line break", () => {
  const line = csvRowLine({
    id: 7,
    createdAt: new Date("2026-11-01T00:00:00Z"),
    actorId: null,
    actorRole: "ANONYMOUS",
    action: "ADMIN_LOGIN_FAILED",
    resourceType: null,
    resourceId: null,
    description: "Failed, sign-in",
    ipAddress: "192.168.1.5",
    metadata: null,
  });
  // 10 columns = 9 separators, plus one comma inside the quoted description = 11 pieces when split naively.
  assert.equal(line.split(",").length, 11);
  assert.ok(line.endsWith("\r\n"));
});
