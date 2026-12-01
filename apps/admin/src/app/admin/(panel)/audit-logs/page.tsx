import Link from "next/link";
import { requireAdmin } from "@/lib/admin-session";
import { auditLogQuerySchema } from "@/lib/validation";
import { listAuditLogs } from "@/services/audit-log.service";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const KNOWN_EVENTS = [
  "ADMIN_LOGIN",
  "ADMIN_LOGOUT",
  "ADMIN_LOGIN_FAILED",
  "ADMIN_LOGIN_THROTTLED",
  "ADMIN_LOGIN_BLOCKED_DISABLED",
  "ADMIN_SEED_CREATED",
  "INSTRUCTOR_ACTIVATED",
  "INSTRUCTOR_DEACTIVATED",
  "INSTRUCTOR_DELETED",
  "INSTRUCTOR_PASSWORD_RESET",
];

function formatDate(value: Date): string {
  return value.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "medium" });
}

export default async function AuditLogsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin();

  const raw = await searchParams;
  const flat = Object.fromEntries(
    Object.entries(raw)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]),
  );
  const parsed = auditLogQuerySchema.safeParse(flat);
  const query = parsed.success ? parsed.data : auditLogQuerySchema.parse({});
  const result = await listAuditLogs(query);

  const pageHref = (page: number) => {
    const params = new URLSearchParams({ action: query.action, from: query.from, to: query.to, page: String(page) });
    return `/admin/audit-logs?${params.toString()}`;
  };

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold">Audit logs</h1>
        <p className="muted mt-2">
          A read-only record of administrator actions and security events. Entries cannot be edited or deleted here.
        </p>
      </header>

      <form method="get" className="neu grid gap-4 p-6 md:grid-cols-[2fr_1fr_1fr_auto] md:items-end" role="search">
        <div>
          <label htmlFor="action" className="field-label">
            Event
          </label>
          <select id="action" name="action" defaultValue={query.action} className="input">
            <option value="">All events</option>
            {KNOWN_EVENTS.map((event) => (
              <option key={event} value={event}>
                {event}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="from" className="field-label">
            From
          </label>
          <input id="from" name="from" type="date" defaultValue={query.from} className="input" />
        </div>
        <div>
          <label htmlFor="to" className="field-label">
            To
          </label>
          <input id="to" name="to" type="date" defaultValue={query.to} className="input" />
        </div>
        <button type="submit" className="btn btn-primary">
          Apply
        </button>
      </form>

      <section className="neu p-6" aria-live="polite">
        <p className="muted mb-4 text-sm">
          {result.total} entr{result.total === 1 ? "y" : "ies"} found
        </p>

        {result.items.length === 0 ? (
          <p className="muted py-10 text-center text-sm">No audit entries match these filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="muted">
                <tr>
                  <th className="pb-3 font-semibold">When</th>
                  <th className="pb-3 font-semibold">Event</th>
                  <th className="pb-3 font-semibold">Actor</th>
                  <th className="pb-3 font-semibold">Target</th>
                  <th className="pb-3 font-semibold">Details</th>
                  <th className="pb-3 font-semibold">IP address</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((entry) => (
                  <tr key={entry.id} className="border-t border-[var(--glass-border)] align-top">
                    <td className="whitespace-nowrap py-3 pr-4 tabular-nums muted">{formatDate(entry.createdAt)}</td>
                    <td className="py-3 pr-4">
                      <span className="badge">{entry.action}</span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 muted">
                      {entry.actorRole}
                      {entry.actorId !== null ? ` #${entry.actorId}` : ""}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 muted">
                      {entry.resourceType ? `${entry.resourceType}${entry.resourceId ? ` #${entry.resourceId}` : ""}` : "-"}
                    </td>
                    <td className="py-3 pr-4">
                      {entry.description}
                      {entry.metadata && Object.keys(entry.metadata as object).length > 0 && (
                        <code className="neu-inset mt-2 block break-all p-2 text-xs muted">
                          {JSON.stringify(entry.metadata)}
                        </code>
                      )}
                    </td>
                    <td className="whitespace-nowrap py-3 tabular-nums muted">{entry.ipAddress ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {result.pageCount > 1 && (
          <nav aria-label="Pagination" className="mt-6 flex items-center justify-between gap-4 text-sm">
            {result.page > 1 ? (
              <Link href={pageHref(result.page - 1)} className="btn h-10 min-h-0 px-4">
                Previous
              </Link>
            ) : (
              <span />
            )}
            <span className="muted">
              Page {result.page} of {result.pageCount}
            </span>
            {result.page < result.pageCount ? (
              <Link href={pageHref(result.page + 1)} className="btn h-10 min-h-0 px-4">
                Next
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
