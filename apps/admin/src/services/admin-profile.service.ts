// My profile for the signed-in administrator: name, password and sessions.
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { hashPassword, verifyPassword } from "../lib/auth";
import { hashAdminSessionToken } from "../lib/security";
import { normalizeFullName } from "../lib/normalize";
import { recordAudit } from "./audit-log.service";

export async function getProfile(adminId: number) {
  return prisma.systemAdministrator.findUnique({
    where: { id: adminId },
    select: { id: true, fullName: true, email: true, lastLoginAt: true, createdAt: true },
  });
}

export async function updateProfileName(admin: { id: number }, fullName: string, options: { ip?: string | null } = {}) {
  const updated = await prisma.systemAdministrator.update({
    where: { id: admin.id },
    data: { fullName: normalizeFullName(fullName) },
    select: { id: true, fullName: true },
  });
  await recordAudit({
    actorId: admin.id,
    actorRole: "SYSTEM_ADMIN",
    action: "ADMIN_PROFILE_UPDATED",
    resourceType: "SystemAdministrator",
    resourceId: String(admin.id),
    description: "Administrator name updated.",
    ipAddress: options.ip ?? null,
    metadata: { field: "fullName" },
  });
  return updated;
}

/** Changes the password. The current password must be correct. Other sessions of this administrator end; this one continues. */
export async function changeAdminPassword(
  admin: { id: number },
  currentSessionToken: string,
  input: { currentPassword: string; newPassword: string },
  options: { ip?: string | null } = {},
): Promise<{ otherSessionsEnded: number }> {
  const row = await prisma.systemAdministrator.findUnique({ where: { id: admin.id }, select: { passwordHash: true } });
  if (!row) throw new AppError(401, "UNAUTHENTICATED", "You must be signed in as an administrator to do this.");

  if (!(await verifyPassword(row.passwordHash, input.currentPassword))) {
    const message = "Your current password is incorrect.";
    throw new AppError(400, "WRONG_CURRENT_PASSWORD", message, { fields: { currentPassword: message } });
  }
  if (await verifyPassword(row.passwordHash, input.newPassword)) {
    const message = "Choose a password that is different from your current one.";
    throw new AppError(400, "PASSWORD_UNCHANGED", message, { fields: { newPassword: message } });
  }

  const keep = hashAdminSessionToken(currentSessionToken);
  const passwordHash = await hashPassword(input.newPassword);
  const [, ended] = await prisma.$transaction([
    prisma.systemAdministrator.update({ where: { id: admin.id }, data: { passwordHash, mustChangePassword: false } }),
    prisma.administratorSession.deleteMany({ where: { administratorId: admin.id, NOT: { tokenHash: keep } } }),
  ]);

  await recordAudit({
    actorId: admin.id,
    actorRole: "SYSTEM_ADMIN",
    action: "ADMIN_PASSWORD_CHANGED",
    resourceType: "SystemAdministrator",
    resourceId: String(admin.id),
    description: "Administrator password changed. Other sessions were ended.",
    ipAddress: options.ip ?? null,
    metadata: { otherSessionsEnded: ended.count },
  });
  return { otherSessionsEnded: ended.count };
}

export async function listOwnSessions(adminId: number, currentSessionToken: string | undefined, now: Date = new Date()) {
  const keep = currentSessionToken ? hashAdminSessionToken(currentSessionToken) : "";
  const rows = await prisma.administratorSession.findMany({
    where: { administratorId: adminId, expiresAt: { gt: now } },
    orderBy: { lastUsedAt: "desc" },
    select: { tokenHash: true, createdAt: true, lastUsedAt: true, expiresAt: true },
  });
  return rows.map((row) => ({
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
    expiresAt: row.expiresAt,
    current: row.tokenHash === keep,
  }));
}

/** Ends every session of this administrator except the one making the request. */
export async function endOtherSessions(admin: { id: number }, currentSessionToken: string, options: { ip?: string | null } = {}) {
  const keep = hashAdminSessionToken(currentSessionToken);
  const ended = await prisma.administratorSession.deleteMany({
    where: { administratorId: admin.id, NOT: { tokenHash: keep } },
  });
  await recordAudit({
    actorId: admin.id,
    actorRole: "SYSTEM_ADMIN",
    action: "ADMIN_SESSIONS_ENDED",
    resourceType: "SystemAdministrator",
    resourceId: String(admin.id),
    description: "Other administrator sessions were ended by the administrator.",
    ipAddress: options.ip ?? null,
    metadata: { sessionsEnded: ended.count },
  });
  return { sessionsEnded: ended.count };
}
