// GET /api/admin/profile   PATCH /api/admin/profile  { "fullName": "..." }
import { assertSameOrigin, errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { clientIp } from "@/lib/request-info";
import { parseOrThrow, profileNameSchema } from "@/lib/validation";
import { getProfile, updateProfileName } from "@/services/admin-profile.service";
import { AppError } from "@/lib/errors";

export async function GET() {
  try {
    const admin = await requireAdminApi();
    const profile = await getProfile(admin.id);
    if (!profile) throw new AppError(404, "NOT_FOUND", "Profile not found.");
    return jsonOk({ profile });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireAdminApi();
    const { fullName } = parseOrThrow(profileNameSchema, await readJsonBody(request));
    return jsonOk({ profile: await updateProfileName(admin, fullName, { ip: clientIp(request) }) });
  } catch (error) {
    return errorResponse(error);
  }
}
