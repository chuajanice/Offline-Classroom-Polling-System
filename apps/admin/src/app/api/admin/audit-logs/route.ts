// GET /api/admin/audit-logs: read-only, filterable, paginated audit trail.
import { errorResponse, jsonOk } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { auditLogQuerySchema, parseOrThrow } from "@/lib/validation";
import { listAuditLogs } from "@/services/audit-log.service";

export async function GET(request: Request) {
  try {
    await requireAdminApi();
    const query = parseOrThrow(auditLogQuerySchema, Object.fromEntries(new URL(request.url).searchParams));
    return jsonOk(await listAuditLogs(query));
  } catch (error) {
    return errorResponse(error);
  }
}
