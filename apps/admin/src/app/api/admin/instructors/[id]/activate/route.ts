// PATCH /api/admin/instructors/[id]/activate
import { assertSameOrigin, errorResponse, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { clientIp } from "@/lib/request-info";
import { parseIdParam } from "@/lib/validation";
import { setInstructorActive } from "@/services/instructor-management.service";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireAdminApi();
    const id = parseIdParam((await context.params).id);
    const instructor = await setInstructorActive(admin, id, true, { ip: clientIp(request) });
    return jsonOk({ instructor });
  } catch (error) {
    return errorResponse(error);
  }
}
