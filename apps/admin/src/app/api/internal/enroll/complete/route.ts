// POST /api/internal/enroll/complete (classroom app -> admin app, loopback only): uses the code and signs the request.
import { errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { requireInternalCall } from "@/lib/internal-call";
import { completeEnrollment } from "@/services/enrollment.service";

export async function POST(request: Request) {
  try {
    requireInternalCall(request);
    const body = (await readJsonBody(request)) as { code?: unknown; csrPem?: unknown };
    const result = await completeEnrollment(
      { code: typeof body.code === "string" ? body.code : "", csrPem: typeof body.csrPem === "string" ? body.csrPem : "" },
      { ip: request.headers.get("x-pollify-client-ip") || null },
    );
    return jsonOk(result, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
