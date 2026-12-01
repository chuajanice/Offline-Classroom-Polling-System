// GET  /api/admin/profile/sessions        : this administrator's active sessions
// POST /api/admin/profile/sessions        : end every session except this one
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, jsonOk } from "@/lib/api";
import { readAdminSessionToken, requireAdminApi } from "@/lib/admin-session";
import { clientIp } from "@/lib/request-info";
import { endOtherSessions, listOwnSessions } from "@/services/admin-profile.service";

export async function GET() {
  try {
    const admin = await requireAdminApi();
    return jsonOk({ sessions: await listOwnSessions(admin.id, await readAdminSessionToken()) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireAdminApi();
    const token = await readAdminSessionToken();
    if (!token) throw new AppError(401, "UNAUTHENTICATED", "You must be signed in as an administrator to do this.");
    return jsonOk(await endOtherSessions(admin, token, { ip: clientIp(request) }));
  } catch (error) {
    return errorResponse(error);
  }
}
