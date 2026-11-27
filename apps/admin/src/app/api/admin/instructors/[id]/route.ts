// GET /api/admin/instructors/[id]: account details only (no classroom content).
import { AppError } from "@/lib/errors";
import { errorResponse, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { parseIdParam } from "@/lib/validation";
import { getInstructorDetail } from "@/services/instructor-management.service";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminApi();
    const id = parseIdParam((await context.params).id);
    const instructor = await getInstructorDetail(id);
    if (!instructor) throw new AppError(404, "NOT_FOUND", "Instructor not found.");
    return jsonOk({ instructor });
  } catch (error) {
    return errorResponse(error);
  }
}
