// Instructor account management for ADMINISTRATORS.
//
// Scope rule: this module reads instructor accounts and queues account changes.
// It never reads classrooms' contents, activities, questions, responses or
// student names. Only counts are returned for classrooms and sessions.
import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma";
import { AppError, isUniqueViolation } from "../lib/errors";
import type { InstructorChangeOperation } from "../generated/prisma/client";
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
    prisma.adminInstructorSnapshot.count({ where }),
    prisma.adminInstructorSnapshot.findMany({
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
  const [instructor, pendingChange] = await Promise.all([
    prisma.adminInstructorSnapshot.findUnique({
      where: { id },
      select: { ...rowSelect, classroomCount: true, activeSessions: true },
    }),
    prisma.pendingInstructorChange.findUnique({
      where: { instructorId: id },
      select: { id: true, operation: true, exportedAt: true },
    }),
  ]);
  return instructor ? { ...instructor, pendingChange } : null;
}

const operationLabels: Record<InstructorChangeOperation, string> = {
  ACTIVATE: "activation",
  DEACTIVATE: "deactivation",
  RESET_PASSWORD: "password reset",
  DELETE: "account deletion",
};

async function queueChange(
  admin: { id: number },
  id: number,
  operation: InstructorChangeOperation,
  options: { reason?: string; ip?: string | null; passwordHash?: string } = {},
) {
  try {
    const pendingChange = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM pollify_sync_identity WHERE id = 1 FOR UPDATE`;
      const current = await tx.adminInstructorSnapshot.findUnique({
        where: { id },
        select: { sourceId: true, email: true, isActive: true, hasHistory: true },
      });
      if (!current) throw new AppError(404, "NOT_FOUND", "Instructor not found.");
      if (operation === "ACTIVATE" || operation === "DEACTIVATE") {
        if (current.isActive === (operation === "ACTIVATE")) {
          throw new AppError(409, "NO_CHANGE", current.isActive ? "This account is already active." : "This account is already inactive.");
        }
      }
      if (operation === "DELETE") {
        if (current.isActive) {
          throw new AppError(409, "INSTRUCTOR_NOT_DELETABLE", "Only a deactivated account can be deleted.");
        }
        if (current.hasHistory) {
          throw new AppError(409, "INSTRUCTOR_HAS_HISTORY", "This account has classroom, retake, or legacy device records. Keep it deactivated to preserve its history.");
        }
      }
      return tx.pendingInstructorChange.create({
        data: {
          id: randomUUID(),
          instructorId: id,
          instructorEmail: current.email,
          sourceId: current.sourceId,
          operation,
          requestedBy: admin.id,
          reason: options.reason,
          passwordHash: options.passwordHash,
        },
        select: { id: true, operation: true },
      });
    });

    await recordAudit({
      actorId: admin.id,
      actorRole: "SYSTEM_ADMIN",
      action: "INSTRUCTOR_CHANGE_QUEUED",
      resourceType: "Instructor",
      resourceId: String(id),
      description: `Queued instructor ${operationLabels[operation]}.`,
      ipAddress: options.ip,
      metadata: { changeId: pendingChange.id },
    });
    return pendingChange;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError(409, "CHANGE_PENDING", "Apply or cancel the pending change before requesting another.");
    }
    throw error;
  }
}

export async function queueInstructorStatus(
  admin: { id: number },
  id: number,
  active: boolean,
  options: { reason?: string; ip?: string | null } = {},
) {
  return queueChange(admin, id, active ? "ACTIVATE" : "DEACTIVATE", options);
}

export async function queueInstructorPasswordReset(admin: { id: number }, id: number, ip: string | null) {
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const pendingChange = await queueChange(admin, id, "RESET_PASSWORD", { passwordHash, ip });
  return { pendingChange, temporaryPassword };
}

export async function queueInstructorDeletion(admin: { id: number }, id: number, ip: string | null) {
  return queueChange(admin, id, "DELETE", { ip });
}

export async function cancelInstructorChange(admin: { id: number }, id: number, changeId: string, ip: string | null) {
  const cancelled = await prisma.pendingInstructorChange.deleteMany({ where: { id: changeId, instructorId: id, exportedAt: null } });
  if (!cancelled.count) throw new AppError(409, "CHANGE_NOT_PENDING", "Only a change that has not been exported can be cancelled.");
  await recordAudit({
    actorId: admin.id,
    actorRole: "SYSTEM_ADMIN",
    action: "INSTRUCTOR_CHANGE_CANCELLED",
    resourceType: "Instructor",
    resourceId: String(id),
    description: "Cancelled a pending instructor account change.",
    ipAddress: ip,
    metadata: { changeId },
  });
}
