/**
 * Client address for throttling and the audit trail. Taken ONLY from the header
 * that our own HTTPS server sets from the real connection (server.mjs). Headers
 * such as X-Forwarded-For are ignored, because any visitor can send those.
 */
export function clientIp(request: Request): string | null {
  return request.headers.get("x-pollify-client-ip") || null;
}
