// POST /api/auth/change-password: the signed-in instructor sets a new password.
// Allowed even while a change is required (it is the only way to clear the flag).
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { loginLimiter } from "@/lib/rate-limit";
import { getCurrentSession, readSessionToken } from "@/lib/session";
import { changePasswordSchema, parseOrThrow } from "@/lib/validation";
import { changeOwnPassword } from "@/services/auth.service";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await getCurrentSession();
    const token = await readSessionToken();
    if (!session || !token) throw new AppError(401, "UNAUTHENTICATED", "You must be logged in to do this.");

    const { currentPassword, newPassword } = parseOrThrow(changePasswordSchema, await readJsonBody(request));

    // The current password is what protects this endpoint, so guess attempts are throttled too.
    const key = `pw-change:${session.instructor.id}`;
    const gate = loginLimiter.check(key);
    if (!gate.allowed) {
      const minutes = Math.ceil(gate.retryAfterSeconds / 60);
      throw new AppError(
        429,
        "TOO_MANY_ATTEMPTS",
        `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
        { headers: { "Retry-After": String(gate.retryAfterSeconds) } },
      );
    }

    try {
      await changeOwnPassword({
        instructorId: session.instructor.id,
        currentSessionToken: token,
        currentPassword,
        newPassword,
      });
    } catch (error) {
      if (error instanceof AppError && error.code === "WRONG_CURRENT_PASSWORD") loginLimiter.recordFailure(key);
      throw error;
    }
    loginLimiter.reset(key);
    return jsonOk({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
