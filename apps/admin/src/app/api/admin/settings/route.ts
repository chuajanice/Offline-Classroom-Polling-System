// GET /api/admin/settings   PATCH /api/admin/settings  { systemName, institutionName }
import { assertSameOrigin, errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { clientIp } from "@/lib/request-info";
import { generalSettingsSchema, parseOrThrow } from "@/lib/validation";
import { SECURITY_POLICY } from "@/lib/security-policy";
import { getGeneralSettings, updateGeneralSettings } from "@/services/system-settings.service";

export async function GET() {
  try {
    await requireAdminApi();
    return jsonOk({ general: await getGeneralSettings(), securityPolicy: SECURITY_POLICY });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireAdminApi();
    const input = parseOrThrow(generalSettingsSchema, await readJsonBody(request));
    return jsonOk({ general: await updateGeneralSettings(admin, input, { ip: clientIp(request) }) });
  } catch (error) {
    return errorResponse(error);
  }
}
