import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { prisma } from "../src/lib/prisma";
import { createKeyAndRequest } from "../src/lib/device-identity";
import { authenticate, createSession, getSessionStateByToken } from "../src/services/auth.service";
import { prisma as adminPrisma } from "../apps/admin/src/lib/prisma";
import { createDeviceCa } from "../apps/admin/src/lib/device-ca";
import { registerDevice } from "../apps/admin/src/services/device-management.service";
import { completeEnrollment, createEnrollmentCode, lookupEnrollmentCode } from "../apps/admin/src/services/enrollment.service";
import { deleteInstructor, resetInstructorPassword, setInstructorActive } from "../apps/admin/src/services/instructor-management.service";

test("admin account management and enrollment against migrated MySQL", async (t) => {
  const id = randomUUID();
  const admin = await prisma.systemAdministrator.create({
    data: { fullName: "Admin workflow fixture", email: `${id}@example.test`, passwordHash: "fixture" },
  });
  const instructorIds: number[] = [];
  const deviceIds: number[] = [];
  const directories: string[] = [];
  t.after(async () => {
    try {
      await prisma.deviceCertificate.deleteMany({ where: { deviceId: { in: deviceIds } } });
      await prisma.deviceEnrollmentCode.deleteMany({ where: { deviceId: { in: deviceIds } } });
      await prisma.registeredDevice.deleteMany({ where: { id: { in: deviceIds } } });
      await prisma.classroom.deleteMany({ where: { instructorId: { in: instructorIds } } });
      await prisma.instructor.deleteMany({ where: { id: { in: instructorIds } } });
      await prisma.auditLog.deleteMany({ where: { actorId: admin.id, actorRole: "SYSTEM_ADMIN" } });
      await prisma.systemAdministrator.delete({ where: { id: admin.id } });
    } finally {
      await Promise.all(directories.map((dir) => rm(dir, { force: true, recursive: true })));
      await prisma.$disconnect();
      if (adminPrisma !== prisma) await adminPrisma.$disconnect();
    }
  });

  async function addInstructor(suffix: string) {
    const instructor = await prisma.instructor.create({
      data: { fullName: "Instructor workflow fixture", email: `${id}-${suffix}@example.test`, passwordHash: "fixture" },
    });
    instructorIds.push(instructor.id);
    return instructor;
  }

  await t.test("reset and deactivate end sessions, and deletion preserves related records", async () => {
    const instructor = await addInstructor("disposable");
    const original = await createSession(instructor.id);
    const reset = await resetInstructorPassword(admin, instructor.id);
    assert.equal(await getSessionStateByToken(original.token), null);
    assert.equal((await authenticate(instructor.email, reset.temporaryPassword)).id, instructor.id);
    assert.equal((await prisma.instructor.findUniqueOrThrow({ where: { id: instructor.id } })).mustChangePassword, true);
    await assert.rejects(deleteInstructor(admin, instructor.id, null), { code: "INSTRUCTOR_NOT_DELETABLE" });
    const replacement = await createSession(instructor.id);
    await setInstructorActive(admin, instructor.id, false);
    assert.equal(await getSessionStateByToken(replacement.token), null);
    await assert.rejects(authenticate(instructor.email, reset.temporaryPassword), { code: "ACCOUNT_DISABLED" });
    await deleteInstructor(admin, instructor.id, null);
    assert.equal(await prisma.instructor.findUnique({ where: { id: instructor.id } }), null);
    assert.equal(await prisma.auditLog.count({ where: { actorId: admin.id, action: "INSTRUCTOR_DELETED", resourceId: String(instructor.id) } }), 1);

    const protectedInstructor = await addInstructor("protected");
    const classroom = await prisma.classroom.create({
      data: { instructorId: protectedInstructor.id, classroomName: "Protected classroom fixture" },
    });
    await setInstructorActive(admin, protectedInstructor.id, false);
    await assert.rejects(deleteInstructor(admin, protectedInstructor.id, null), { code: "INSTRUCTOR_HAS_HISTORY" });
    assert.equal((await prisma.classroom.findUniqueOrThrow({ where: { id: classroom.id } })).instructorId, protectedInstructor.id);
  });

  await t.test("a code is consumed once and replacement certificates revoke the previous serial", async (enroll) => {
    const dir = await mkdtemp(join(tmpdir(), "pollify-ca-"));
    directories.push(dir);
    const passphrase = randomUUID();
    const env = { DEVICE_CA_DIR: dir, DEVICE_CA_PASSPHRASE: passphrase };
    const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
    Object.assign(process.env, env);
    enroll.after(() => {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
    await createDeviceCa(dir, passphrase);
    const device = await registerDevice(admin, {
      label: id, ownerType: "STUDENT", studentReference: id, instructorId: 0, verifiedInPerson: true,
    });
    deviceIds.push(device.id);
    const firstCode = await createEnrollmentCode(admin, device.id);
    const { deviceIdentifier } = await lookupEnrollmentCode(firstCode.code);
    const firstKey = await createKeyAndRequest(deviceIdentifier);
    const otherKey = await createKeyAndRequest(deviceIdentifier);
    const first = await completeEnrollment({ code: firstCode.code, csrPem: firstKey.csrPem });
    await assert.rejects(completeEnrollment({ code: firstCode.code, csrPem: otherKey.csrPem }), { code: "INVALID_CODE" });
    const replacementCode = await createEnrollmentCode(admin, device.id);
    const replacement = await completeEnrollment({ code: replacementCode.code, csrPem: otherKey.csrPem });
    assert.notEqual(replacement.serialNumber, first.serialNumber);
    const oldCertificate = await prisma.deviceCertificate.findUniqueOrThrow({ where: { serialNumber: first.serialNumber } });
    assert.equal(oldCertificate.status, "REVOKED");
  });
});
