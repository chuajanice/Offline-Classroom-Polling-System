// GET /api/admin/instructors: searchable, filterable, sortable, paginated list.
import { errorResponse, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { instructorListQuerySchema, parseOrThrow } from "@/lib/validation";
import { listInstructors } from "@/services/instructor-management.service";

export async function GET(request: Request) {
  try {
    await requireAdminApi();
    const query = parseOrThrow(instructorListQuerySchema, Object.fromEntries(new URL(request.url).searchParams));
    return jsonOk(await listInstructors(query));
  } catch (error) {
    return errorResponse(error);
  }
}
