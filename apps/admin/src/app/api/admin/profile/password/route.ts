// POST /api/admin/profile/password  { currentPassword, newPassword }
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { readAdminSessionToken, requireAdminApi } from "@/lib/admin-session";
import { adminLoginLimiter } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request-info";
import { adminPasswordChangeSchema, parseOrThrow } from "@/lib/validation";
import { changeAdminPassword } from "@/services/admin-profile.service";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireAdminApi();
    const token = await readAdminSessionToken();
    if (!token) throw new AppError(401, "UNAUTHENTICATED", "You must be signed in as an administrator to do this.");
    const input = parseOrThrow(adminPasswordChangeSchema, await readJsonBody(request));

    // The current password guards this endpoint, so guessing attempts are throttled.
    const key = `pw-change:${admin.id}`;
    const gate = adminLoginLimiter.check(key);
    if (!gate.allowed) {
      const minutes = Math.max(1, Math.ceil(gate.retryAfterSeconds / 60));
      throw new AppError(429, "TOO_MANY_ATTEMPTS", `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
    }
    try {
      const result = await changeAdminPassword(admin, token, input, { ip: clientIp(request) });
      adminLoginLimiter.reset(key);
      return jsonOk({ ok: true, ...result });
    } catch (error) {
      if (error instanceof AppError && error.code === "WRONG_CURRENT_PASSWORD") adminLoginLimiter.recordFailure(key);
      throw error;
    }
  } catch (error) {
    return errorResponse(error);
  }
}
