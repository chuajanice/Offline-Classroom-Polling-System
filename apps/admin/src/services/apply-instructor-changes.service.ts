import type { InstructorChangeOperation } from "../generated/prisma/client";
import { instructorChangeBundleSchema } from "../lib/instructor-sync";
import { prisma } from "../lib/prisma";

const auditActions = {
  ACTIVATE: "INSTRUCTOR_ACTIVATED",
  DEACTIVATE: "INSTRUCTOR_DEACTIVATED",
  RESET_PASSWORD: "INSTRUCTOR_PASSWORD_RESET",
  DELETE: "INSTRUCTOR_DELETED",
} satisfies Record<InstructorChangeOperation, string>;

export async function applyInstructorChangeBundle(input: unknown, database = prisma) {
  const bundle = instructorChangeBundleSchema.parse(input);
  if (new Set(bundle.changes.map((change) => change.id)).size !== bundle.changes.length) {
    throw new Error("The change file contains duplicate request IDs.");
  }
  const identity = await database.pollifySyncIdentity.findUniqueOrThrow({ where: { id: 1 } });
  if (identity.sourceId !== bundle.sourceId) {
    throw new Error("This change file belongs to a different Docker database.");
  }

  let applied = 0;
  let alreadyProcessed = 0;
  const rejected: { instructorId: number; message: string }[] = [];

  for (const change of bundle.changes) {
    const outcome = await database.$transaction(async (tx) => {
      const claimed = await tx.instructorChangeReceipt.createMany({
        data: [{ id: change.id, result: "APPLIED" }],
        skipDuplicates: true,
      });
      if (!claimed.count) {
        return tx.instructorChangeReceipt.findUniqueOrThrow({ where: { id: change.id } });
      }

      const id = change.instructorId;
      const current = await tx.instructor.findUnique({ where: { id }, select: { email: true } });
      let rejection: string | undefined;
      let sessionsEnded = 0;
      if (current?.email !== change.instructorEmail) {
        rejection = "The instructor account is missing or its email has changed.";
      } else if (change.operation === "DELETE") {
        try {
          const deleted = await tx.instructor.deleteMany({ where: { id, isActive: false } });
          if (!deleted.count) rejection = "Only an existing deactivated account can be deleted.";
        } catch (error) {
          if ((error as { code?: string } | null)?.code !== "P2003") throw error;
          rejection = "This account has protected classroom, retake, or legacy device history.";
        }
      } else {
        const data = change.operation === "RESET_PASSWORD"
          ? { passwordHash: change.passwordHash, mustChangePassword: true }
          : { isActive: change.operation === "ACTIVATE" };
        await tx.instructor.update({ where: { id }, data });
        if (change.operation !== "ACTIVATE") {
          sessionsEnded = (await tx.instructorSession.deleteMany({ where: { instructorId: id } })).count;
        }
      }

      if (rejection) {
        return tx.instructorChangeReceipt.update({
          where: { id: change.id },
          data: { result: "REJECTED", message: rejection },
        });
      }
      await tx.auditLog.create({
        data: {
          actorRole: "SYSTEM_ADMIN",
          action: auditActions[change.operation],
          resourceType: "Instructor",
          resourceId: String(id),
          description: "Instructor account change applied from the Windows Admin export.",
          metadata: {
            changeId: change.id,
            sessionsEnded,
            ...(change.operation === "DEACTIVATE" ? { reason: change.reason } : {}),
          },
        },
      });
      return "APPLIED_NOW" as const;
    });

    if (outcome === "APPLIED_NOW") applied++;
    else if (outcome.result === "APPLIED") alreadyProcessed++;
    else rejected.push({ instructorId: change.instructorId, message: outcome.message ?? "Change rejected." });
  }

  return { applied, alreadyProcessed, rejected };
}
