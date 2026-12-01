// POST /api/enroll/complete  { code, csrPem }  ->  the device certificate. The code is used up here.
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { callAdminInternal, enrollLimiter, enrollmentClientIp } from "@/lib/enroll";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = enrollmentClientIp(request);
    const gate = enrollLimiter.check(`enroll:${ip}`);
    if (!gate.allowed) {
      throw new AppError(429, "TOO_MANY_ATTEMPTS", "Too many attempts from this device. Wait 15 minutes and try again.");
    }
    const body = (await readJsonBody(request)) as { code?: unknown; csrPem?: unknown };
    try {
      return jsonOk(await callAdminInternal("/api/internal/enroll/complete", { code: body.code, csrPem: body.csrPem }, ip), 201);
    } catch (error) {
      if (error instanceof AppError && error.status === 400) enrollLimiter.recordFailure(`enroll:${ip}`);
      throw error;
    }
  } catch (error) {
    return errorResponse(error);
  }
}
