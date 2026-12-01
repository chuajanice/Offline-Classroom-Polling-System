// Server side of device enrollment (Phase 8b). Passes requests to the admin app on
// THIS computer over the loopback-only internal listener, with the shared secret.
// The classroom app never holds the CA key and never signs anything itself.
import { AppError } from "./errors";
import { FailedAttemptLimiter } from "./rate-limit";

const ADMIN_INTERNAL_URL = process.env.ADMIN_INTERNAL_URL ?? "http://127.0.0.1:3002";

/** Failed enrollment attempts per browser address: 10 per 15 minutes. */
export const enrollLimiter = new FailedAttemptLimiter(10, 15 * 60 * 1000);

export function enrollmentClientIp(request: Request): string {
  return request.headers.get("x-pollify-client-ip") || "unknown";
}

export async function callAdminInternal(path: string, body: unknown, clientIp: string): Promise<unknown> {
  const secret = process.env.ENROLLMENT_SHARED_SECRET ?? "";
  if (secret.length < 32) {
    throw new AppError(503, "ENROLLMENT_UNAVAILABLE", "Device enrollment is not set up on this computer yet.");
  }

  let response: Response;
  try {
    response = await fetch(`${ADMIN_INTERNAL_URL}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Pollify-Internal-Secret": secret,
        "X-Pollify-Client-IP": clientIp,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
  } catch {
    throw new AppError(
      503,
      "ENROLLMENT_UNAVAILABLE",
      "The certificate service is not running on this computer. Ask the administrator to start the admin app.",
    );
  }

  const data = (await response.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  if (!response.ok) {
    throw new AppError(response.status, data?.error?.code ?? "ENROLLMENT_FAILED", data?.error?.message ?? "Enrollment failed.");
  }
  return data;
}
