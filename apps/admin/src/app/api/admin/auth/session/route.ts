// GET /api/admin/auth/session: who is signed in? 401 when nobody is.
import { errorResponse, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";

export async function GET() {
  try {
    const admin = await requireAdminApi();
    return jsonOk({ admin });
  } catch (error) {
    return errorResponse(error);
  }
}
