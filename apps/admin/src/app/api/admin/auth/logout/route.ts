// POST /api/admin/auth/logout: end the current administrator session on the server.
import { assertSameOrigin, errorResponse, jsonOk } from "@/lib/api";
import { clearAdminSessionCookie, getCurrentAdmin, readAdminSessionToken } from "@/lib/admin-session";
import { deleteAdminSession } from "@/services/admin-auth.service";
import { recordAudit } from "@/services/audit-log.service";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await getCurrentAdmin();
    const token = await readAdminSessionToken();
    if (token) await deleteAdminSession(token);
    if (admin) {
      await recordAudit({
        actorId: admin.id,
        actorRole: "SYSTEM_ADMIN",
        action: "ADMIN_LOGOUT",
        resourceType: "SystemAdministrator",
        resourceId: String(admin.id),
        description: "Administrator signed out.",
      });
    }
    const response = jsonOk({ ok: true });
    clearAdminSessionCookie(response, request);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
