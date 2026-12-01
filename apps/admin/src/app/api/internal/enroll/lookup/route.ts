// POST /api/internal/enroll/lookup (classroom app -> admin app, loopback only): checks a code without using it.
import { errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { requireInternalCall } from "@/lib/internal-call";
import { lookupEnrollmentCode } from "@/services/enrollment.service";

export async function POST(request: Request) {
  try {
    requireInternalCall(request);
    const body = (await readJsonBody(request)) as { code?: unknown };
    return jsonOk(await lookupEnrollmentCode(typeof body.code === "string" ? body.code : ""));
  } catch (error) {
    return errorResponse(error);
  }
}
