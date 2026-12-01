// GET /api/admin/certificates: all device certificates (filter by status, paginated).
import { errorResponse, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { certificateListQuerySchema, parseOrThrow } from "@/lib/validation";
import { listCertificates } from "@/services/device-certificate.service";

export async function GET(request: Request) {
  try {
    await requireAdminApi();
    const query = parseOrThrow(certificateListQuerySchema, Object.fromEntries(new URL(request.url).searchParams));
    return jsonOk(await listCertificates(query));
  } catch (error) {
    return errorResponse(error);
  }
}
