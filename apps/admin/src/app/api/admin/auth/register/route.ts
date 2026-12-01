// POST /api/admin/auth/register: create the first and only bootstrap administrator.
import { assertSameOrigin, errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { setAdminSessionCookie } from "@/lib/admin-session";
import { normalizeAdminEmail, normalizeFullName } from "@/lib/normalize";
import { adminRegisterSchema, parseOrThrow } from "@/lib/validation";
import { createAdminSession, registerFirstAdmin } from "@/services/admin-auth.service";
import { recordAudit } from "@/services/audit-log.service";
import { clientIp } from "@/lib/request-info";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const input = parseOrThrow(adminRegisterSchema, await readJsonBody(request));
    const admin = await registerFirstAdmin({
      fullName: normalizeFullName(input.fullName),
      email: normalizeAdminEmail(input.email),
      password: input.password,
    });
    const { token, expiresAt } = await createAdminSession(admin.id);
    const ip = clientIp(request);

    await recordAudit({
      actorId: admin.id,
      actorRole: "SYSTEM_ADMIN",
      action: "ADMIN_REGISTER_CREATED",
      resourceType: "SystemAdministrator",
      resourceId: String(admin.id),
      description: "First administrator account was created.",
      ipAddress: ip,
    });

    const response = jsonOk({ admin }, 201);
    setAdminSessionCookie(response, request, token, expiresAt);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
