// Business logic for instructor accounts and sessions.
//
// Framework-free on purpose: no cookies, no Next.js, no HTTP. The API layer
// (src/app/api/auth/*) and the session helpers (src/lib/session.ts) call into
// this file, and the integration tests call it directly.
import { prisma } from "../lib/prisma";
import { AppError, isUniqueViolation } from "../lib/errors";
import { getDummyHash, hashPassword, verifyPassword } from "../lib/auth";
import { normalizeEmail, normalizeFullName } from "../lib/normalize";
import { SESSION_TTL_MS, generateSessionToken, hashSessionToken } from "../lib/security";

/** The only instructor fields that ever leave the server. Never the hash. */
export type PublicInstructor = { id: number; fullName: string; email: string };
const publicSelect = { id: true, fullName: true, email: true } as const;

export async function registerInstructor(input: {
  fullName: string;
  email: string;
  password: string;
}): Promise<PublicInstructor> {
  const passwordHash = await hashPassword(input.password);
  try {
    return await prisma.instructor.create({
      data: {
        fullName: normalizeFullName(input.fullName),
        email: normalizeEmail(input.email),
        passwordHash,
      },
      select: publicSelect,
    });
  } catch (error) {
    // The unique index on instructors.email is the race-safe duplicate check:
    // two simultaneous registrations cannot both succeed.
    if (isUniqueViolation(error)) {
      const message = "An account with this email address already exists.";
      throw new AppError(409, "EMAIL_TAKEN", message, { fields: { email: message } });
    }
    throw error;
  }
}

/** Verifies credentials. The failure is identical for "no such e-mail" and "wrong password". */
export async function authenticate(emailInput: string, password: string): Promise<PublicInstructor> {
  const instructor = await prisma.instructor.findUnique({ where: { email: normalizeEmail(emailInput) } });
  const passwordOk = await verifyPassword(instructor?.passwordHash ?? (await getDummyHash()), password);
  if (!instructor || !passwordOk) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
  }
  // Checked only after the password is verified, so a disabled account is not revealed to strangers.
  if (!instructor.isActive) {
    throw new AppError(403, "ACCOUNT_DISABLED", "This account is disabled. Contact your administrator.");
  }
  await prisma.instructor.update({ where: { id: instructor.id }, data: { lastLoginAt: new Date() } });
  return { id: instructor.id, fullName: instructor.fullName, email: instructor.email };
}

/** Creates a session row and returns the raw token (for the cookie) once. Only its hash is stored. */
export async function createSession(
  instructorId: number,
  now: Date = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateSessionToken();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  // Housekeeping: expired rows are useless, so each login removes them.
  await prisma.instructorSession.deleteMany({ where: { expiresAt: { lt: now } } });
  await prisma.instructorSession.create({
    data: { instructorId, tokenHash: hashSessionToken(token), expiresAt },
  });
  return { token, expiresAt };
}

/** What a valid session tells the app: who is signed in, and whether a password change comes first. */
export type SessionState = { instructor: PublicInstructor; mustChangePassword: boolean };

/** Resolves a cookie token to the session state, or null if missing, unknown, expired or disabled. */
export async function getSessionStateByToken(
  token: string | undefined,
  now: Date = new Date(),
): Promise<SessionState | null> {
  if (!token || token.length > 128) return null;

  const session = await prisma.instructorSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: {
      id: true,
      expiresAt: true,
      instructor: { select: { ...publicSelect, isActive: true, mustChangePassword: true } },
    },
  });
  if (!session) return null;

  if (session.expiresAt <= now) {
    await prisma.instructorSession.deleteMany({ where: { id: session.id } });
    return null;
  }
  // A deactivated instructor loses access on the very next request, even with an open session.
  if (!session.instructor.isActive) return null;

  const { isActive: _isActive, mustChangePassword, ...instructor } = session.instructor;
  return { instructor, mustChangePassword };
}

/** Resolves a cookie token to its instructor, or null. */
export async function getInstructorBySessionToken(
  token: string | undefined,
  now: Date = new Date(),
): Promise<PublicInstructor | null> {
  return (await getSessionStateByToken(token, now))?.instructor ?? null;
}

/** True when an administrator reset the password and the instructor has not changed it yet. */
export async function isPasswordChangeRequired(instructorId: number): Promise<boolean> {
  const row = await prisma.instructor.findUnique({ where: { id: instructorId }, select: { mustChangePassword: true } });
  return row?.mustChangePassword === true;
}

/**
 * The signed-in instructor sets a new password. The current password must be
 * correct. Every OTHER open session is ended, so an old or leaked session stops
 * working; the session making the change stays signed in.
 */
export async function changeOwnPassword(input: {
  instructorId: number;
  currentSessionToken: string;
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  const instructor = await prisma.instructor.findUnique({
    where: { id: input.instructorId },
    select: { passwordHash: true },
  });
  if (!instructor) throw new AppError(401, "UNAUTHENTICATED", "You must be logged in to do this.");

  if (!(await verifyPassword(instructor.passwordHash, input.currentPassword))) {
    const message = "Your current password is incorrect.";
    throw new AppError(400, "WRONG_CURRENT_PASSWORD", message, { fields: { currentPassword: message } });
  }
  if (await verifyPassword(instructor.passwordHash, input.newPassword)) {
    const message = "Choose a password that is different from your current one.";
    throw new AppError(400, "PASSWORD_UNCHANGED", message, { fields: { newPassword: message } });
  }

  const passwordHash = await hashPassword(input.newPassword);
  const keepTokenHash = hashSessionToken(input.currentSessionToken);
  await prisma.$transaction([
    prisma.instructor.update({
      where: { id: input.instructorId },
      data: { passwordHash, mustChangePassword: false },
    }),
    prisma.instructorSession.deleteMany({
      where: { instructorId: input.instructorId, NOT: { tokenHash: keepTokenHash } },
    }),
  ]);
}

/** Logout: really invalidates the session on the server. Safe to call with an unknown token. */
export async function deleteSession(token: string): Promise<void> {
  await prisma.instructorSession.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
}
