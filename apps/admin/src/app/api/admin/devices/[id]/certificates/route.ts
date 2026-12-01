// GET  /api/admin/devices/[id]/certificates: certificates of one device.
// POST /api/admin/devices/[id]/certificates: issue a certificate from the device's signing request.
import { assertSameOrigin, errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { clientIp } from "@/lib/request-info";
import { issueCertificateSchema, parseIdParam, parseOrThrow } from "@/lib/validation";
import { issueDeviceCertificate, listDeviceCertificates } from "@/services/device-certificate.service";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminApi();
    const id = parseIdParam((await context.params).id);
    return jsonOk({ certificates: await listDeviceCertificates(id) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireAdminApi();
    const id = parseIdParam((await context.params).id);
    const { csrPem } = parseOrThrow(issueCertificateSchema, await readJsonBody(request));
    const result = await issueDeviceCertificate(admin, id, csrPem, { ip: clientIp(request) });
    return jsonOk(result, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
