import Link from "next/link";
import { requireAdmin } from "@/lib/admin-session";
import { certificateListQuerySchema } from "@/lib/validation";
import { listCertificates } from "@/services/device-certificate.service";
import { CertificateRevokeButton } from "@/components/admin/CertificateRevokeButton";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function formatDate(value: Date | null): string {
  return value ? value.toLocaleDateString("en-PH", { dateStyle: "medium" }) : "-";
}

const BADGE: Record<string, string> = { ACTIVE: "badge-ok", EXPIRED: "badge", REVOKED: "badge-bad" };

export default async function CertificatesPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin();

  const raw = await searchParams;
  const flat = Object.fromEntries(
    Object.entries(raw)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]),
  );
  const parsed = certificateListQuerySchema.safeParse(flat);
  const query = parsed.success ? parsed.data : certificateListQuerySchema.parse({});
  const result = await listCertificates(query);

  const pageHref = (page: number) => `/admin/certificates?${new URLSearchParams({ status: query.status, page: String(page) })}`;

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold">Device certificates</h1>
        <p className="muted mt-2">
          Certificates issued by the device certificate authority. Issue or revoke them from a device's page.
        </p>
      </header>

      <form method="get" className="neu grid gap-4 p-6 md:grid-cols-[1fr_auto] md:items-end" role="search">
        <div>
          <label htmlFor="status" className="field-label">
            Status
          </label>
          <select id="status" name="status" defaultValue={query.status} className="input">
            <option value="all">All certificates</option>
            <option value="active">Active</option>
            <option value="expired">Expired</option>
            <option value="revoked">Revoked</option>
          </select>
        </div>
        <button type="submit" className="btn btn-primary">
          Apply
        </button>
      </form>

      <section className="neu p-6" aria-live="polite">
        <p className="muted mb-4 text-sm">
          {result.total} certificate{result.total === 1 ? "" : "s"} found
        </p>
        {result.items.length === 0 ? (
          <p className="muted py-10 text-center text-sm">No certificates match these filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="muted">
                <tr>
                  <th className="pb-3 font-semibold">Device</th>
                  <th className="pb-3 font-semibold">Serial</th>
                  <th className="pb-3 font-semibold">Issued</th>
                  <th className="pb-3 font-semibold">Expires</th>
                  <th className="pb-3 font-semibold">Status</th>
                  <th className="pb-3 font-semibold">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((cert) => (
                  <tr key={cert.id} className="border-t border-[var(--glass-border)] align-top">
                    <td className="py-3 pr-4">
                      <Link href={`/admin/devices/${cert.device.id}`} className="font-semibold underline-offset-4 hover:underline">
                        {cert.device.label}
                      </Link>
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs">{cert.serialNumber.slice(0, 12)}...</td>
                    <td className="whitespace-nowrap py-3 pr-4 tabular-nums muted">{formatDate(cert.issuedAt)}</td>
                    <td className="whitespace-nowrap py-3 pr-4 tabular-nums muted">{formatDate(cert.expiresAt)}</td>
                    <td className="py-3 pr-4">
                      <span className={`badge ${BADGE[cert.effective]}`}>{cert.effective.charAt(0) + cert.effective.slice(1).toLowerCase()}</span>
                      {cert.revocationReason && <p className="muted mt-1 text-xs">{cert.revocationReason}</p>}
                    </td>
                    <td className="py-3">{cert.effective === "ACTIVE" && <CertificateRevokeButton id={cert.id} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {result.pageCount > 1 && (
          <nav aria-label="Pagination" className="mt-6 flex items-center justify-between text-sm">
            {result.page > 1 ? <Link href={pageHref(result.page - 1)} className="btn h-10 min-h-0 px-4">Previous</Link> : <span />}
            <span className="muted">Page {result.page} of {result.pageCount}</span>
            {result.page < result.pageCount ? <Link href={pageHref(result.page + 1)} className="btn h-10 min-h-0 px-4">Next</Link> : <span />}
          </nav>
        )}
      </section>
    </div>
  );
}
