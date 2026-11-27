// PATCH /api/admin/instructors/[id]/deactivate  body: { "reason": "..." }
import { assertSameOrigin, errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { clientIp } from "@/lib/request-info";
import { deactivateSchema, parseIdParam, parseOrThrow } from "@/lib/validation";
import { setInstructorActive } from "@/services/instructor-management.service";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireAdminApi();
    const id = parseIdParam((await context.params).id);
    const { reason } = parseOrThrow(deactivateSchema, await readJsonBody(request));
    const instructor = await setInstructorActive(admin, id, false, { reason, ip: clientIp(request) });
    return jsonOk({ instructor });
  } catch (error) {
    return errorResponse(error);
  }
}
