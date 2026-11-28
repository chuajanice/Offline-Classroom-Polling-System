import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { requireAdmin } from "@/lib/admin-session";
import { deviceListQuerySchema } from "@/lib/validation";
import { listDevices } from "@/services/device-management.service";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function formatDate(value: Date | null): string {
  return value ? value.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }) : "-";
}

export default async function DevicesPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin();

  const raw = await searchParams;
  const flat = Object.fromEntries(
    Object.entries(raw)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]),
  );
  const parsed = deviceListQuerySchema.safeParse(flat);
  const query = parsed.success ? parsed.data : deviceListQuerySchema.parse({});
  const result = await listDevices(query);

  const pageHref = (page: number) => {
    const params = new URLSearchParams({ q: query.q, owner: query.owner, status: query.status, page: String(page) });
    return `/admin/devices?${params.toString()}`;
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Device registry</h1>
          <p className="muted mt-2">
            Student and instructor devices registered after an in-person school ID check. Students keep no accounts.
          </p>
        </div>
        <Link href="/admin/devices/register" className="btn btn-primary">
          <Plus size={18} aria-hidden /> Register device
        </Link>
      </header>

      <form method="get" className="neu grid gap-4 p-6 md:grid-cols-[2fr_1fr_1fr_auto] md:items-end" role="search">
        <div>
          <label htmlFor="q" className="field-label">
            Search by label or student number
          </label>
          <div className="relative">
            <Search size={16} aria-hidden className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input id="q" name="q" defaultValue={query.q} className="input pl-10" placeholder="e.g. Lab PC 3 or 2026-0412" />
          </div>
        </div>
        <div>
          <label htmlFor="owner" className="field-label">
            Owner
          </label>
          <select id="owner" name="owner" defaultValue={query.owner} className="input">
            <option value="all">All owners</option>
            <option value="STUDENT">Students</option>
            <option value="INSTRUCTOR">Instructors</option>
          </select>
        </div>
        <div>
          <label htmlFor="status" className="field-label">
            Status
          </label>
          <select id="status" name="status" defaultValue={query.status} className="input">
            <option value="all">All devices</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
        </div>
        <button type="submit" className="btn btn-primary">
          Apply
        </button>
      </form>

      <section className="neu p-6" aria-live="polite">
        <p className="muted mb-4 text-sm">
          {result.total} device{result.total === 1 ? "" : "s"} found
        </p>

        {result.items.length === 0 ? (
          <p className="muted py-10 text-center text-sm">No devices match these filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="muted">
                <tr>
                  <th className="pb-3 font-semibold">Label</th>
                  <th className="pb-3 font-semibold">Owner</th>
                  <th className="pb-3 font-semibold">Status</th>
                  <th className="pb-3 font-semibold">Verified</th>
                  <th className="pb-3 font-semibold">Registered</th>
                  <th className="pb-3 font-semibold">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((device) => (
                  <tr key={device.id} className="border-t border-[var(--glass-border)]">
                    <td className="py-3 pr-4 font-semibold">{device.label}</td>
                    <td className="py-3 pr-4">
                      {device.ownerType === "STUDENT" ? (
                        <span>Student {device.studentReference}</span>
                      ) : (
                        <span>Instructor {device.instructor?.fullName ?? "-"}</span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <span className={`badge ${device.status === "ACTIVE" ? "badge-ok" : "badge-bad"}`}>
                        {device.status === "ACTIVE" ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 tabular-nums muted">{formatDate(device.verifiedAt)}</td>
                    <td className="whitespace-nowrap py-3 pr-4 tabular-nums muted">{formatDate(device.createdAt)}</td>
                    <td className="py-3 text-right">
                      <Link href={`/admin/devices/${device.id}`} className="btn h-10 min-h-0 px-4">
                        View
                      </Link>
                    </td>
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
