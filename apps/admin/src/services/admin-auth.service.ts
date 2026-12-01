// Business logic for ADMINISTRATOR accounts and sessions.
// Framework-free: no cookies, no Next.js, no HTTP.
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { getDummyHash, hashPassword, verifyPassword } from "../lib/auth";
import { normalizeAdminEmail } from "../lib/normalize";
import { isUniqueViolation } from "../lib/errors";
import {
  ADMIN_LAST_USED_REFRESH_MS,
  isIdleExpired,
  ADMIN_SESSION_TTL_MS,
  generateAdminSessionToken,
  hashAdminSessionToken,
} from "../lib/security";

export type AdminPublic = { id: number; fullName: string; email: string; mustChangePassword: boolean };
const publicSelect = { id: true, fullName: true, email: true, mustChangePassword: true } as const;

export async function hasAnyAdmin(): Promise<boolean> {
  return (await prisma.systemAdministrator.count()) > 0;
}

/** Creates the sole bootstrap administrator. Registration is closed after the first account exists. */
export async function registerFirstAdmin(input: {
  fullName: string;
  email: string;
  password: string;
}): Promise<AdminPublic> {
  const email = normalizeAdminEmail(input.email);
  const passwordHash = await hashPassword(input.password);
  try {
    return await prisma.$transaction(async (tx) => {
      const existingGuard = await tx.administratorBootstrap.findUnique({ where: { id: 1 } });
      if (existingGuard) {
        throw new AppError(403, "REGISTRATION_CLOSED", "Administrator registration is closed.");
      }

      // Existing installations may have a seeded administrator but no guard yet.
      // In that case, create the guard and close registration.
      if ((await tx.systemAdministrator.count()) > 0) {
        await tx.administratorBootstrap.create({ data: { id: 1 } });
        throw new AppError(403, "REGISTRATION_CLOSED", "Administrator registration is closed.");
      }

      await tx.administratorBootstrap.create({ data: { id: 1 } });
      return tx.systemAdministrator.create({
        data: {
          fullName: input.fullName,
          email,
          passwordHash,
          isActive: true,
          mustChangePassword: false,
        },
        select: publicSelect,
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError(409, "REGISTRATION_CLOSED", "An administrator account already exists.");
    }
    throw error;
  }
}

/**
 * Verifies administrator credentials. The password is checked BEFORE the
 * active flag, so an unknown e-mail, a wrong password and a disabled account
 * all look the same to someone who does not know the password. Only a correct
 * password reveals that the account is disabled.
 */
export async function authenticateAdmin(emailInput: string, password: string): Promise<AdminPublic> {
  const admin = await prisma.systemAdministrator.findUnique({
    where: { email: normalizeAdminEmail(emailInput) },
  });
  const passwordOk = await verifyPassword(admin?.passwordHash ?? (await getDummyHash()), password);
  if (!admin || !passwordOk) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
  }
  if (!admin.isActive) {
    throw new AppError(403, "ACCOUNT_DISABLED", "This administrator account is disabled. Contact the system owner.");
  }
  return { id: admin.id, fullName: admin.fullName, email: admin.email, mustChangePassword: admin.mustChangePassword };
}

/** Creates a session row and returns the raw token once. Only its hash is stored. */
export async function createAdminSession(
  administratorId: number,
  now: Date = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateAdminSessionToken();
  const expiresAt = new Date(now.getTime() + ADMIN_SESSION_TTL_MS);

  await prisma.administratorSession.deleteMany({ where: { expiresAt: { lt: now } } });
  await prisma.administratorSession.create({
    data: { administratorId, tokenHash: hashAdminSessionToken(token), expiresAt, lastUsedAt: now },
  });
  await prisma.systemAdministrator.update({ where: { id: administratorId }, data: { lastLoginAt: now } });
  return { token, expiresAt };
}

/**
 * Resolves a cookie token to an active administrator, or null. Missing, unknown,
 * expired and disabled-account sessions all return null.
 */
export async function getAdminBySessionToken(
  token: string | undefined,
  now: Date = new Date(),
): Promise<AdminPublic | null> {
  if (!token || token.length > 128) return null;

  const session = await prisma.administratorSession.findUnique({
    where: { tokenHash: hashAdminSessionToken(token) },
    select: {
      id: true,
      expiresAt: true,
      lastUsedAt: true,
      administrator: { select: { ...publicSelect, isActive: true } },
    },
  });
  if (!session) return null;

  if (session.expiresAt <= now || isIdleExpired(session.lastUsedAt, now)) {
    await prisma.administratorSession.deleteMany({ where: { id: session.id } });
    return null;
  }
  // Disabling an administrator takes effect immediately, even for open sessions.
  if (!session.administrator.isActive) return null;

  if (now.getTime() - session.lastUsedAt.getTime() > ADMIN_LAST_USED_REFRESH_MS) {
    await prisma.administratorSession.update({ where: { id: session.id }, data: { lastUsedAt: now } });
  }
  const { isActive: _isActive, ...admin } = session.administrator;
  return admin;
}

/** Logout: deletes the session row. Safe to call with an unknown token. */
export async function deleteAdminSession(token: string): Promise<void> {
  await prisma.administratorSession.deleteMany({ where: { tokenHash: hashAdminSessionToken(token) } });
}

/** Counts currently valid administrator sessions (for the dashboard). */
export async function countActiveAdminSessions(now: Date = new Date()): Promise<number> {
  return prisma.administratorSession.count({ where: { expiresAt: { gt: now } } });
}
