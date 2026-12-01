// POST /api/enroll/lookup  { code }  ->  the device's name and identifier, without using the code.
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
    const body = (await readJsonBody(request)) as { code?: unknown };
    try {
      return jsonOk(await callAdminInternal("/api/internal/enroll/lookup", { code: body.code }, ip));
    } catch (error) {
      if (error instanceof AppError && error.status === 400) enrollLimiter.recordFailure(`enroll:${ip}`);
      throw error;
    }
  } catch (error) {
    return errorResponse(error);
  }
}
