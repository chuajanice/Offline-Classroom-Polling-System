import { test } from "node:test";
import assert from "node:assert/strict";
import { adminPasswordChangeSchema, generalSettingsSchema, profileNameSchema } from "../src/lib/validation";
import { SECURITY_POLICY } from "../src/lib/security-policy";

test("a new administrator password needs at least 12 characters", () => {
  assert.throws(() => adminPasswordChangeSchema.parse({ currentPassword: "old", newPassword: "short-pass1" }));
  assert.equal(adminPasswordChangeSchema.parse({ currentPassword: "old", newPassword: "long-enough-12" }).newPassword, "long-enough-12");
});

test("the current password is required to change the password", () => {
  assert.throws(() => adminPasswordChangeSchema.parse({ currentPassword: "", newPassword: "long-enough-12" }));
});

test("the name is trimmed and must be at least two characters", () => {
  assert.equal(profileNameSchema.parse({ fullName: "  System Administrator  " }).fullName, "System Administrator");
  assert.throws(() => profileNameSchema.parse({ fullName: " A " }));
});

test("general settings require a system name and default the institution name", () => {
  assert.throws(() => generalSettingsSchema.parse({ systemName: "x" }));
  assert.equal(generalSettingsSchema.parse({ systemName: "Pollify" }).institutionName, "");
});

test("the security policy shown to administrators matches the enforced values", () => {
  assert.equal(SECURITY_POLICY.sessionLifetimeHours, 4);
  assert.equal(SECURITY_POLICY.idleTimeoutMinutes, 30);
  assert.equal(SECURITY_POLICY.minimumAdminPasswordLength, 12);
});
