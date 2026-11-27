// POST /api/admin/auth/login: verify administrator credentials and start a session.
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { adminIpLimiter, adminLoginLimiter } from "@/lib/rate-limit";
import { setAdminSessionCookie } from "@/lib/admin-session";
import { adminLoginSchema, parseOrThrow } from "@/lib/validation";
import { normalizeAdminEmail } from "@/lib/normalize";
import { authenticateAdmin, createAdminSession } from "@/services/admin-auth.service";
import { recordAudit } from "@/services/audit-log.service";
import { clientIp } from "@/lib/request-info";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { email, password } = parseOrThrow(adminLoginSchema, await readJsonBody(request));
    const key = normalizeAdminEmail(email);
    const ip = clientIp(request);

    const ipKey = ip ? `ip:${ip}` : null;
    const ipGate = ipKey ? adminIpLimiter.check(ipKey) : { allowed: true, retryAfterSeconds: 0 };
    const gate = adminLoginLimiter.check(key);
    const blocked = !ipGate.allowed ? ipGate : !gate.allowed ? gate : null;
    if (blocked) {
      const minutes = Math.max(1, Math.ceil(blocked.retryAfterSeconds / 60));
      await recordAudit({
        actorRole: "ANONYMOUS",
        action: "ADMIN_LOGIN_THROTTLED",
        description: "Administrator login blocked after repeated failures.",
        ipAddress: ip,
      });
      throw new AppError(
        429,
        "TOO_MANY_ATTEMPTS",
        `Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
        { headers: { "Retry-After": String(blocked.retryAfterSeconds) } },
      );
    }

    let admin;
    try {
      admin = await authenticateAdmin(email, password);
    } catch (error) {
      if (error instanceof AppError && error.status === 401) {
        adminLoginLimiter.recordFailure(key);
        if (ipKey) adminIpLimiter.recordFailure(ipKey);
        await recordAudit({
          actorRole: "ANONYMOUS",
          action: "ADMIN_LOGIN_FAILED",
          description: "Failed administrator sign-in attempt.",
          ipAddress: ip,
        });
      }
      if (error instanceof AppError && error.status === 403) {
        await recordAudit({
          actorRole: "ANONYMOUS",
          action: "ADMIN_LOGIN_BLOCKED_DISABLED",
          description: "Sign-in attempt to a disabled administrator account.",
          ipAddress: ip,
        });
      }
      throw error;
    }

    adminLoginLimiter.reset(key);
    const { token, expiresAt } = await createAdminSession(admin.id);
    await recordAudit({
      actorId: admin.id,
      actorRole: "SYSTEM_ADMIN",
      action: "ADMIN_LOGIN",
      resourceType: "SystemAdministrator",
      resourceId: String(admin.id),
      description: "Administrator signed in.",
      ipAddress: ip,
    });

    const response = jsonOk({ admin, mustChangePassword: admin.mustChangePassword });
    setAdminSessionCookie(response, request, token, expiresAt);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
