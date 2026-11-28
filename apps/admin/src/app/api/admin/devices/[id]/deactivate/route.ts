// PATCH /api/admin/devices/[id]/deactivate  body: { "reason": "..." }
import { assertSameOrigin, errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { clientIp } from "@/lib/request-info";
import { deactivateSchema, parseIdParam, parseOrThrow } from "@/lib/validation";
import { setDeviceActive } from "@/services/device-management.service";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireAdminApi();
    const id = parseIdParam((await context.params).id);
    const { reason } = parseOrThrow(deactivateSchema, await readJsonBody(request));
    const device = await setDeviceActive(admin, id, false, { reason, ip: clientIp(request) });
    return jsonOk({ device });
  } catch (error) {
    return errorResponse(error);
  }
}
