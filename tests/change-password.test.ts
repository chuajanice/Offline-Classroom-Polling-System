// Integration tests for the forced password change against the REAL database.
// Covers: a reset account is flagged, the wrong current password is refused,
// reusing the same password is refused, a valid change clears the flag, ends
// the OTHER sessions and keeps the current one, and the old password stops working.
//
// Test rows use e-mails starting "phase6-" and are removed afterwards.
import "dotenv/config";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { prisma } from "../src/lib/prisma";
import { AppError } from "../src/lib/errors";
import { hashPassword } from "../src/lib/auth";
import {
  authenticate,
  changeOwnPassword,
  createSession,
  getSessionStateByToken,
  isPasswordChangeRequired,
} from "../src/services/auth.service";

const run = randomBytes(4).toString("hex");
const email = `phase6-${run}@example.test`;
const OLD = "temporary-pass-1234";
const NEW = "my-own-password-5678";

async function removeTestData() {
  await prisma.instructor.deleteMany({ where: { email: { startsWith: "phase6-" } } });
}

before(async () => {
  await removeTestData();
  await prisma.instructor.create({
    data: { fullName: "Reset Teacher", email, passwordHash: await hashPassword(OLD), mustChangePassword: true },
  });
});
after(async () => {
  await removeTestData();
  await prisma.$disconnect();
});

describe("forced password change", () => {
  it("a reset account is flagged and its session reports the flag", async () => {
    const who = await authenticate(email, OLD);
    assert.equal(await isPasswordChangeRequired(who.id), true);
    const { token } = await createSession(who.id);
    const state = await getSessionStateByToken(token);
    assert.equal(state?.mustChangePassword, true);
  });

  it("refuses a wrong current password with a field error", async () => {
    const who = await authenticate(email, OLD);
    const { token } = await createSession(who.id);
    await assert.rejects(
      changeOwnPassword({ instructorId: who.id, currentSessionToken: token, currentPassword: "not-it-at-all", newPassword: NEW }),
      (e: unknown) => e instanceof AppError && e.code === "WRONG_CURRENT_PASSWORD" && e.status === 400,
    );
  });

  it("refuses reusing the same password", async () => {
    const who = await authenticate(email, OLD);
    const { token } = await createSession(who.id);
    await assert.rejects(
      changeOwnPassword({ instructorId: who.id, currentSessionToken: token, currentPassword: OLD, newPassword: OLD }),
      (e: unknown) => e instanceof AppError && e.code === "PASSWORD_UNCHANGED",
    );
  });

  it("a valid change clears the flag, keeps this session, ends the others and retires the old password", async () => {
    const who = await authenticate(email, OLD);
    const current = await createSession(who.id);
    const other = await createSession(who.id);

    await changeOwnPassword({
      instructorId: who.id,
      currentSessionToken: current.token,
      currentPassword: OLD,
      newPassword: NEW,
    });

    assert.equal(await isPasswordChangeRequired(who.id), false, "flag cleared");
    assert.equal((await getSessionStateByToken(current.token))?.mustChangePassword, false, "current session continues");
    assert.equal(await getSessionStateByToken(other.token), null, "other session ended");

    await assert.rejects(authenticate(email, OLD), (e: unknown) => e instanceof AppError && e.status === 401);
    const again = await authenticate(email, NEW);
    assert.equal(again.id, who.id, "new password signs in");
  });
});
