import { test } from "node:test";
import assert from "node:assert/strict";
import { deviceListQuerySchema, registerDeviceSchema } from "../src/lib/validation";

const base = { label: "Lab PC 3", verifiedInPerson: true };

test("a student device needs a valid school student number", () => {
  const ok = registerDeviceSchema.parse({ ...base, ownerType: "STUDENT", studentReference: "2026-0412" });
  assert.equal(ok.studentReference, "2026-0412");
  assert.throws(() => registerDeviceSchema.parse({ ...base, ownerType: "STUDENT", studentReference: "" }));
  assert.throws(() => registerDeviceSchema.parse({ ...base, ownerType: "STUDENT", studentReference: "ab" }));
  assert.throws(() => registerDeviceSchema.parse({ ...base, ownerType: "STUDENT", studentReference: "x y; DROP" }));
});

test("an instructor device needs an instructor to be chosen", () => {
  const ok = registerDeviceSchema.parse({ ...base, ownerType: "INSTRUCTOR", instructorId: "4" });
  assert.equal(ok.instructorId, 4);
  assert.throws(() => registerDeviceSchema.parse({ ...base, ownerType: "INSTRUCTOR", instructorId: "" }));
});

test("registration is refused until the in-person identity check is confirmed", () => {
  assert.throws(
    () => registerDeviceSchema.parse({ ...base, verifiedInPerson: false, ownerType: "STUDENT", studentReference: "2026-0412" }),
    /checked in person/,
  );
});

test("the label is required and bounded", () => {
  assert.throws(() => registerDeviceSchema.parse({ ...base, label: " ", ownerType: "INSTRUCTOR", instructorId: "1" }));
  assert.throws(() => registerDeviceSchema.parse({ ...base, label: "x".repeat(121), ownerType: "INSTRUCTOR", instructorId: "1" }));
});

test("list filters accept only known owner and status values", () => {
  assert.deepEqual(deviceListQuerySchema.parse({}), { q: "", owner: "all", status: "all", page: 1 });
  assert.throws(() => deviceListQuerySchema.parse({ owner: "ADMIN" }));
  assert.throws(() => deviceListQuerySchema.parse({ status: "deleted" }));
});
