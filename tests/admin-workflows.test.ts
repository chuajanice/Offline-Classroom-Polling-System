import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { prisma } from "../src/lib/prisma";
import { authenticate, createSession, getSessionStateByToken } from "../src/services/auth.service";

const localUrl = process.env.POLLIFY_ADMIN_TEST_DATABASE_URL;

test("manual instructor changes between Windows Admin and the classroom database", { skip: !localUrl }, async (t) => {
  const dockerUrl = process.env.DATABASE_URL;
  assert.notEqual(localUrl, dockerUrl);
  process.env.DATABASE_URL = localUrl;
  const { createAdminPrismaClient, prisma: local } = await import("../apps/admin/src/lib/prisma");
  const { applyInstructorChangeBundle } = await import("../apps/admin/src/services/apply-instructor-changes.service");
  const { importInstructorSnapshot, exportInstructorChanges } = await import("../apps/admin/src/services/instructor-sync.service");
  const { cancelInstructorChange, getInstructorDetail, queueInstructorDeletion, queueInstructorPasswordReset, queueInstructorStatus } =
    await import("../apps/admin/src/services/instructor-management.service");
  process.env.DATABASE_URL = dockerUrl;

  const dockerClient = createAdminPrismaClient(dockerUrl);
  const { sourceId } = await dockerClient.pollifySyncIdentity.findUniqueOrThrow({ where: { id: 1 } });
  const folder = await mkdtemp(join(tmpdir(), "pollify-sync-"));
  const email = `${randomUUID()}@example.test`;
  const admin = await local.systemAdministrator.create({
    data: { fullName: "Sync fixture", email, passwordHash: "fixture" },
  });
  const instructor = await prisma.instructor.create({
    data: { fullName: "Instructor sync fixture", email, passwordHash: "fixture" },
  });
  const ids: string[] = [];
  t.after(async () => {
    try {
      await prisma.classroom.deleteMany({ where: { instructorId: instructor.id } });
      await prisma.instructor.deleteMany({ where: { id: instructor.id } });
      await prisma.auditLog.deleteMany({
        where: { resourceType: "Instructor", resourceId: String(instructor.id) },
      });
      await dockerClient.instructorChangeReceipt.deleteMany({ where: { id: { in: ids } } });
      await local.pendingInstructorChange.deleteMany({ where: { instructorId: instructor.id } });
      await local.adminInstructorSnapshot.deleteMany({ where: { id: instructor.id } });
      await local.auditLog.deleteMany({ where: { actorId: admin.id, actorRole: "SYSTEM_ADMIN" } });
      await local.systemAdministrator.deleteMany({ where: { id: admin.id } });
    } finally {
      await rm(folder, { recursive: true, force: true });
      await Promise.all([dockerClient.$disconnect(), local.$disconnect(), prisma.$disconnect()]);
    }
  });

  async function pull() {
    const row = await prisma.instructor.findUnique({
      where: { id: instructor.id },
      select: {
        id: true, email: true, fullName: true, isActive: true,
        mustChangePassword: true, createdAt: true, lastLoginAt: true,
      },
    });
    const receipts = await dockerClient.instructorChangeReceipt.findMany({ where: { id: { in: ids } } });
    return importInstructorSnapshot([
      { type: "source", version: 1, sourceId },
      ...(row ? [{ type: "instructor", ...row, classroomCount: 0, activeSessions: 0, hasHistory: false }] : []),
      ...receipts.map((receipt) => ({ type: "receipt", ...receipt })),
      { type: "end" },
    ].map((record) => JSON.stringify(record)).join("\n"));
  }

  async function exportFile(name: string) {
    const path = join(folder, `${name}.json`);
    assert.equal(await exportInstructorChanges(path), 1);
    return JSON.parse(await readFile(path, "utf8"));
  }

  assert.equal(await pull(), 1);
  const session = await createSession(instructor.id);
  const { pendingChange, temporaryPassword } = await queueInstructorPasswordReset(admin, instructor.id, null);
  ids.push(pendingChange.id);
  assert.equal((await getInstructorDetail(instructor.id))?.pendingChange?.operation, "RESET_PASSWORD");
  assert.ok(await getSessionStateByToken(session.token));
  await assert.rejects(authenticate(email, temporaryPassword), { code: "INVALID_CREDENTIALS" });
  await assert.rejects(queueInstructorStatus(admin, instructor.id, false), { code: "CHANGE_PENDING" });

  const reset = await exportFile("reset");
  await assert.rejects(cancelInstructorChange(admin, instructor.id, pendingChange.id, null), { code: "CHANGE_NOT_PENDING" });
  assert.equal(JSON.stringify(reset).includes(temporaryPassword), false);
  await assert.rejects(applyInstructorChangeBundle({ ...reset, sourceId: randomUUID() }, dockerClient), /different Docker database/);
  assert.equal((await applyInstructorChangeBundle(reset, dockerClient)).applied, 1);
  assert.equal(await getSessionStateByToken(session.token), null);
  assert.equal((await authenticate(email, temporaryPassword)).id, instructor.id);
  assert.equal((await applyInstructorChangeBundle(reset, dockerClient)).alreadyProcessed, 1);
  await pull();
  assert.equal((await getInstructorDetail(instructor.id))?.pendingChange, null);
  assert.equal((await getInstructorDetail(instructor.id))?.mustChangePassword, true);

  const cancelled = await queueInstructorStatus(admin, instructor.id, false, { reason: "Cancel test" });
  await cancelInstructorChange(admin, instructor.id, cancelled.id, null);
  const deactivate = await queueInstructorStatus(admin, instructor.id, false, { reason: "Account review" });
  ids.push(deactivate.id);
  assert.equal((await authenticate(email, temporaryPassword)).id, instructor.id);
  assert.equal((await applyInstructorChangeBundle(await exportFile("deactivate"), dockerClient)).applied, 1);
  await assert.rejects(authenticate(email, temporaryPassword), { code: "ACCOUNT_DISABLED" });
  await pull();

  const deletion = await queueInstructorDeletion(admin, instructor.id, null);
  ids.push(deletion.id);
  const classroom = await prisma.classroom.create({
    data: { instructorId: instructor.id, classroomName: "Protected history" },
  });
  assert.equal((await applyInstructorChangeBundle(await exportFile("delete-protected"), dockerClient)).rejected.length, 1);
  assert.ok(await prisma.instructor.findUnique({ where: { id: instructor.id } }));
  await pull();
  assert.equal((await getInstructorDetail(instructor.id))?.pendingChange, null);
  await prisma.classroom.delete({ where: { id: classroom.id } });

  const activate = await queueInstructorStatus(admin, instructor.id, true);
  ids.push(activate.id);
  assert.equal((await applyInstructorChangeBundle(await exportFile("activate"), dockerClient)).applied, 1);
  assert.equal((await authenticate(email, temporaryPassword)).id, instructor.id);
  await pull();
  assert.equal((await getInstructorDetail(instructor.id))?.isActive, true);
  assert.equal(await local.instructor.count(), 0);
});
