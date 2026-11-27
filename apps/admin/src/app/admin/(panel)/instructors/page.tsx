import Link from "next/link";
import { Search } from "lucide-react";
import { requireAdmin } from "@/lib/admin-session";
import { instructorListQuerySchema } from "@/lib/validation";
import { listInstructors } from "@/services/instructor-management.service";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function formatDate(value: Date | null): string {
  return value ? value.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }) : "Never";
}

export default async function InstructorsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin();

  const raw = await searchParams;
  const flat = Object.fromEntries(
    Object.entries(raw)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]),
  );
  const parsed = instructorListQuerySchema.safeParse(flat);
  const query = parsed.success ? parsed.data : instructorListQuerySchema.parse({});
  const result = await listInstructors(query);

  const pageHref = (page: number) => {
    const params = new URLSearchParams({
      q: query.q,
      status: query.status,
      sort: query.sort,
      dir: query.dir,
      page: String(page),
    });
    return `/admin/instructors?${params.toString()}`;
  };

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold">Instructor accounts</h1>
        <p className="muted mt-2">
          Activate, deactivate and reset instructor accounts. Classroom contents are not visible here.
        </p>
      </header>

      <form method="get" className="neu grid gap-4 p-6 md:grid-cols-[2fr_1fr_1fr_1fr_auto] md:items-end" role="search">
        <div>
          <label htmlFor="q" className="field-label">
            Search by name or email
          </label>
          <div className="relative">
            <Search size={16} aria-hidden className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input id="q" name="q" defaultValue={query.q} className="input pl-10" placeholder="e.g. maria or @school.edu" />
          </div>
        </div>
        <div>
          <label htmlFor="status" className="field-label">
            Status
          </label>
          <select id="status" name="status" defaultValue={query.status} className="input">
            <option value="all">All accounts</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
        </div>
        <div>
          <label htmlFor="sort" className="field-label">
            Sort by
          </label>
          <select id="sort" name="sort" defaultValue={query.sort} className="input">
            <option value="registered">Registration date</option>
            <option value="lastLogin">Last login</option>
            <option value="name">Name</option>
          </select>
        </div>
        <div>
          <label htmlFor="dir" className="field-label">
            Order
          </label>
          <select id="dir" name="dir" defaultValue={query.dir} className="input">
            <option value="desc">Newest / latest first</option>
            <option value="asc">Oldest / earliest first</option>
          </select>
        </div>
        <button type="submit" className="btn btn-primary">
          Apply
        </button>
      </form>

      <section className="neu p-6" aria-live="polite">
        <p className="muted mb-4 text-sm">
          {result.total} account{result.total === 1 ? "" : "s"} found
        </p>

        {result.items.length === 0 ? (
          <p className="muted py-10 text-center text-sm">No instructor accounts match these filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="muted">
                <tr>
                  <th className="pb-3 font-semibold">ID</th>
                  <th className="pb-3 font-semibold">Name</th>
                  <th className="pb-3 font-semibold">Email</th>
                  <th className="pb-3 font-semibold">Status</th>
                  <th className="pb-3 font-semibold">Registered</th>
                  <th className="pb-3 font-semibold">Last login</th>
                  <th className="pb-3 font-semibold">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((instructor) => (
                  <tr key={instructor.id} className="border-t border-[var(--glass-border)]">
                    <td className="py-3 pr-4 tabular-nums">{instructor.id}</td>
                    <td className="py-3 pr-4 font-semibold">{instructor.fullName}</td>
                    <td className="py-3 pr-4 muted">{instructor.email}</td>
                    <td className="py-3 pr-4">
                      <span className={`badge ${instructor.isActive ? "badge-ok" : "badge-bad"}`}>
                        {instructor.isActive ? "Active" : "Inactive"}
                      </span>
                      {instructor.mustChangePassword && <span className="badge ml-2">Must change password</span>}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 tabular-nums muted">{formatDate(instructor.createdAt)}</td>
                    <td className="whitespace-nowrap py-3 pr-4 tabular-nums muted">{formatDate(instructor.lastLoginAt)}</td>
                    <td className="py-3 text-right">
                      <Link href={`/admin/instructors/${instructor.id}`} className="btn h-10 min-h-0 px-4">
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
