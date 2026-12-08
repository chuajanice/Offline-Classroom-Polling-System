import { z } from "zod";
import { assertSameOrigin, errorResponse, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { clientIp } from "@/lib/request-info";
import { parseIdParam, parseOrThrow } from "@/lib/validation";
import { cancelInstructorChange } from "@/services/instructor-management.service";

export async function DELETE(request: Request, context: { params: Promise<{ id: string; changeId: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireAdminApi();
    const { id, changeId } = await context.params;
    await cancelInstructorChange(admin, parseIdParam(id), parseOrThrow(z.uuid(), changeId), clientIp(request));
    return jsonOk({ cancelled: true });
  } catch (error) {
    return errorResponse(error);
  }
}
