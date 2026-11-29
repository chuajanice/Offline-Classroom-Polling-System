// POST /api/admin/devices/[id]/enrollment-codes: create a one-time code for an active device.
import { assertSameOrigin, errorResponse, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { clientIp } from "@/lib/request-info";
import { parseIdParam } from "@/lib/validation";
import { createEnrollmentCode } from "@/services/enrollment.service";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireAdminApi();
    const id = parseIdParam((await context.params).id);
    const result = await createEnrollmentCode(admin, id, { ip: clientIp(request) });
    return jsonOk({ code: result.code, expiresAt: result.expiresAt }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
