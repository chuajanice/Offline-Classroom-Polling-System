// Instructor account management for ADMINISTRATORS.
//
// Scope rule: this module reads and changes account status and credentials only.
// It never reads classrooms' contents, activities, questions, responses or
// student names. Only counts are returned for classrooms and sessions.
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { hashPassword } from "../lib/auth";
import { generateTemporaryPassword } from "../lib/temp-password";
import type { InstructorListQuery } from "../lib/validation";
import { recordAudit } from "./audit-log.service";

const PAGE_SIZE = 20;

const rowSelect = {
  id: true,
  fullName: true,
  email: true,
  isActive: true,
  mustChangePassword: true,
  createdAt: true,
  lastLoginAt: true,
} as const;

export type InstructorRow = {
  id: number;
  fullName: string;
  email: string;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: Date;
  lastLoginAt: Date | null;
};

export async function listInstructors(query: InstructorListQuery) {
  const where = {
    ...(query.q
      ? { OR: [{ fullName: { contains: query.q } }, { email: { contains: query.q } }] }
      : {}),
    ...(query.status === "active" ? { isActive: true } : {}),
    ...(query.status === "inactive" ? { isActive: false } : {}),
  };

  const orderField = { registered: "createdAt", lastLogin: "lastLoginAt", name: "fullName" } as const;
  const orderBy = { [orderField[query.sort]]: query.dir } as const;

  const [total, items] = await Promise.all([
    prisma.instructor.count({ where }),
    prisma.instructor.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: rowSelect,
    }),
  ]);

  return {
    items: items as InstructorRow[],
    total,
    page: query.page,
    pageSize: PAGE_SIZE,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

export async function getInstructorDetail(id: number) {
  const instructor = await prisma.instructor.findUnique({
    where: { id },
    select: { ...rowSelect, _count: { select: { classrooms: true } } },
  });
  if (!instructor) return null;

  const activeSessions = await prisma.instructorSession.count({
    where: { instructorId: id, expiresAt: { gt: new Date() } },
  });

  const { _count, ...row } = instructor;
  return { ...(row as InstructorRow), classroomCount: _count.classrooms, activeSessions };
}

async function findOrThrow(id: number): Promise<InstructorRow> {
  const instructor = await prisma.instructor.findUnique({ where: { id }, select: rowSelect });
  if (!instructor) throw new AppError(404, "NOT_FOUND", "Instructor not found.");
  return instructor as InstructorRow;
}

/** Activates or deactivates an account. Deactivation also ends every open session in the same transaction. */
export async function setInstructorActive(
  admin: { id: number },
  id: number,
  active: boolean,
  options: { reason?: string; ip?: string | null } = {},
): Promise<InstructorRow> {
  const current = await findOrThrow(id);
  if (current.isActive === active) {
    throw new AppError(409, "NO_CHANGE", active ? "This account is already active." : "This account is already inactive.");
  }

  let sessionsEnded = 0;
  if (active) {
    await prisma.instructor.update({ where: { id }, data: { isActive: true } });
  } else {
    const [, deleted] = await prisma.$transaction([
      prisma.instructor.update({ where: { id }, data: { isActive: false } }),
      prisma.instructorSession.deleteMany({ where: { instructorId: id } }),
    ]);
    sessionsEnded = deleted.count;
  }

  await recordAudit({
    actorId: admin.id,
    actorRole: "SYSTEM_ADMIN",
    action: active ? "INSTRUCTOR_ACTIVATED" : "INSTRUCTOR_DEACTIVATED",
    resourceType: "Instructor",
    resourceId: String(id),
    description: active ? "Instructor account activated." : "Instructor account deactivated.",
    ipAddress: options.ip ?? null,
    metadata: active ? undefined : { reason: options.reason ?? "", sessionsEnded },
  });

  return { ...current, isActive: active };
}

/**
 * Sets a random temporary password, marks the account for a mandatory change,
 * and ends its open sessions. The temporary password is returned ONCE to the
 * administrator for private hand-over. It is never stored in plain text and never logged.
 */
export async function resetInstructorPassword(
  admin: { id: number },
  id: number,
  options: { ip?: string | null } = {},
): Promise<{ temporaryPassword: string }> {
  await findOrThrow(id);
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  await prisma.$transaction([
    prisma.instructor.update({ where: { id }, data: { passwordHash, mustChangePassword: true } }),
    prisma.instructorSession.deleteMany({ where: { instructorId: id } }),
  ]);

  await recordAudit({
    actorId: admin.id,
    actorRole: "SYSTEM_ADMIN",
    action: "INSTRUCTOR_PASSWORD_RESET",
    resourceType: "Instructor",
    resourceId: String(id),
    description: "Instructor password reset. A change is required at next sign-in.",
    ipAddress: options.ip ?? null,
  });

  return { temporaryPassword };
}

/** Removes a deactivated account while MySQL protects its classroom and device history. */
export async function deleteInstructor(admin: { id: number }, id: number, ip: string | null) {
  await findOrThrow(id);
  try {
    await prisma.$transaction(async (tx) => {
      const deleted = await tx.instructor.deleteMany({ where: { id, isActive: false } });
      if (deleted.count !== 1) {
        throw new AppError(409, "INSTRUCTOR_NOT_DELETABLE", "Only an existing deactivated account can be deleted.");
      }
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          actorRole: "SYSTEM_ADMIN",
          action: "INSTRUCTOR_DELETED",
          resourceType: "Instructor",
          resourceId: String(id),
          description: "Deactivated instructor account permanently deleted.",
          ipAddress: ip?.slice(0, 45),
        },
      });
    });
  } catch (error) {
    if ((error as { code?: string } | null)?.code === "P2003") {
      throw new AppError(409, "INSTRUCTOR_HAS_HISTORY", "This account has classroom, retake, or device records. Keep the account deactivated to preserve that history.");
    }
    throw error;
  }
}
