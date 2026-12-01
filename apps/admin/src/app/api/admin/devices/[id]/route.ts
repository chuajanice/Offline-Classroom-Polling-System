// GET /api/admin/devices/[id]: device details and its audit history.
import { AppError } from "@/lib/errors";
import { errorResponse, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { parseIdParam } from "@/lib/validation";
import { getDeviceDetail } from "@/services/device-management.service";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminApi();
    const id = parseIdParam((await context.params).id);
    const result = await getDeviceDetail(id);
    if (!result) throw new AppError(404, "NOT_FOUND", "Device not found.");
    return jsonOk(result);
  } catch (error) {
    return errorResponse(error);
  }
}
