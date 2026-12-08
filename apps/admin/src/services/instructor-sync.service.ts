import { open, unlink } from "node:fs/promises";
import { prisma } from "../lib/prisma";
import { instructorChangeBundleSchema, parseInstructorSnapshot } from "../lib/instructor-sync";

export async function importInstructorSnapshot(document: string) {
  const { sourceId, instructors, receipts } = parseInstructorSnapshot(document);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM pollify_sync_identity WHERE id = 1 FOR UPDATE`;
    const local = await tx.pollifySyncIdentity.findUniqueOrThrow({ where: { id: 1 } });
    if (local.sourceId === sourceId) {
      throw new Error("The source and destination are the same database. Set up a dedicated local Admin database.");
    }

    const pendingOtherSource = await tx.pendingInstructorChange.count({
      where: { sourceId: { not: sourceId } },
    });
    if (pendingOtherSource) throw new Error("This export belongs to a different Docker database. Resolve the current pending changes first.");

    await tx.adminInstructorSnapshot.deleteMany();
    for (let offset = 0; offset < instructors.length; offset += 500) {
      await tx.adminInstructorSnapshot.createMany({ data: instructors.slice(offset, offset + 500) });
    }

    for (let offset = 0; offset < receipts.length; offset += 500) {
      const receiptById = new Map(receipts.slice(offset, offset + 500).map((receipt) => [receipt.id, receipt]));
      const pending = await tx.pendingInstructorChange.findMany({
        where: { sourceId, id: { in: [...receiptById.keys()] } },
        select: { id: true, instructorId: true, requestedBy: true },
      });

      for (const change of pending) {
        const receipt = receiptById.get(change.id);
        if (!receipt) continue;
        const cleared = await tx.pendingInstructorChange.deleteMany({ where: { id: change.id } });
        if (!cleared.count) continue;
        await tx.auditLog.create({
          data: {
            actorId: change.requestedBy,
            actorRole: "SYSTEM_ADMIN",
            action: receipt.result === "APPLIED" ? "INSTRUCTOR_CHANGE_SYNCED" : "INSTRUCTOR_CHANGE_REJECTED",
            resourceType: "Instructor",
            resourceId: String(change.instructorId),
            description: receipt.message ?? "Docker confirmed the instructor account change.",
            metadata: { changeId: change.id },
          },
        });
      }
    }
  }, { timeout: 30_000 });
  return instructors.length;
}

export async function exportInstructorChanges(path: string) {
  const output = await open(path, "wx", 0o600);
  let written = false;
  try {
    const changes = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM pollify_sync_identity WHERE id = 1 FOR UPDATE`;
      await tx.pendingInstructorChange.updateMany({ where: { exportedAt: null }, data: { exportedAt: new Date() } });
      return tx.pendingInstructorChange.findMany({ where: { exportedAt: { not: null } }, orderBy: { createdAt: "asc" } });
    });
    if (!changes.length) return 0;
    const sourceId = changes[0].sourceId;
    if (changes.some((change) => change.sourceId !== sourceId)) {
      throw new Error("Pending changes belong to different Docker databases.");
    }
    const bundle = instructorChangeBundleSchema.parse({ version: 1, sourceId, changes });
    await output.writeFile(JSON.stringify(bundle) + "\n", "utf8");
    await output.close();
    written = true;
    return changes.length;
  } finally {
    if (!written) {
      await output.close().catch(() => undefined);
      await unlink(path).catch(() => undefined);
    }
  }
}
