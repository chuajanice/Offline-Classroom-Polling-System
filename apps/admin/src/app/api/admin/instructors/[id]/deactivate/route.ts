// PATCH /api/admin/instructors/[id]/deactivate  body: { "reason": "..." }
import { assertSameOrigin, errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { clientIp } from "@/lib/request-info";
import { deactivateSchema, parseIdParam, parseOrThrow } from "@/lib/validation";
import { queueInstructorStatus } from "@/services/instructor-management.service";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireAdminApi();
    const id = parseIdParam((await context.params).id);
    const { reason } = parseOrThrow(deactivateSchema, await readJsonBody(request));
    const pendingChange = await queueInstructorStatus(admin, id, false, { reason, ip: clientIp(request) });
    return jsonOk({ pendingChange }, 202);
  } catch (error) {
    return errorResponse(error);
  }
}
