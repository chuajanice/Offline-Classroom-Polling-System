// POST /api/admin/instructors/[id]/reset-password
// Returns a one-time temporary password for private hand-over. It is not stored or logged in plain text.
import { assertSameOrigin, errorResponse, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { clientIp } from "@/lib/request-info";
import { parseIdParam } from "@/lib/validation";
import { queueInstructorPasswordReset } from "@/services/instructor-management.service";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireAdminApi();
    const id = parseIdParam((await context.params).id);
    const result = await queueInstructorPasswordReset(admin, id, clientIp(request));
    return jsonOk(result, 202);
  } catch (error) {
    return errorResponse(error);
  }
}
