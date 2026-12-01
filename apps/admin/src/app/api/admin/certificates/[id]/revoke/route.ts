// PATCH /api/admin/certificates/[id]/revoke  body: { "reason": "..." }
import { assertSameOrigin, errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { clientIp } from "@/lib/request-info";
import { parseIdParam, parseOrThrow, revokeCertificateSchema } from "@/lib/validation";
import { revokeCertificate } from "@/services/device-certificate.service";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireAdminApi();
    const id = parseIdParam((await context.params).id);
    const { reason } = parseOrThrow(revokeCertificateSchema, await readJsonBody(request));
    return jsonOk(await revokeCertificate(admin, id, reason, { ip: clientIp(request) }));
  } catch (error) {
    return errorResponse(error);
  }
}
