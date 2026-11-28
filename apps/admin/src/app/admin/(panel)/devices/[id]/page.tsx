import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/admin-session";
import { parseIdParam } from "@/lib/validation";
import { getDeviceDetail } from "@/services/device-management.service";
import { DeviceActions } from "@/components/admin/DeviceActions";

export const dynamic = "force-dynamic";

function formatDate(value: Date | null): string {
  return value ? value.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }) : "-";
}

export default async function DeviceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();

  let id: number;
  try {
    id = parseIdParam((await params).id);
  } catch {
    notFound();
  }
  const result = await getDeviceDetail(id);
  if (!result) notFound();
  const { device, history } = result;

  return (
    <div className="space-y-8">
      <Link href="/admin/devices" className="muted inline-flex items-center gap-2 text-sm font-semibold">
        <ArrowLeft size={16} aria-hidden /> Back to device registry
      </Link>

      <header>
        <h1 className="text-3xl font-bold">{device.label}</h1>
        <p className="muted mt-2">
          {device.ownerType === "STUDENT" ? `Student ${device.studentReference}` : `Instructor ${device.instructor?.fullName ?? "-"}`}
        </p>
      </header>

      <section className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <div className="neu p-6">
            <h2 className="mb-4 text-lg font-bold">Device</h2>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="muted">Status</dt>
                <dd>
                  <span className={`badge ${device.status === "ACTIVE" ? "badge-ok" : "badge-bad"}`}>
                    {device.status === "ACTIVE" ? "Active" : "Inactive"}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="muted">Owner type</dt>
                <dd>{device.ownerType === "STUDENT" ? "Student" : "Instructor"}</dd>
              </div>
              <div>
                <dt className="muted">Identifier</dt>
                <dd className="break-all font-mono text-xs">{device.deviceIdentifier}</dd>
              </div>
              <div>
                <dt className="muted">Identity verified</dt>
                <dd className="tabular-nums">{formatDate(device.verifiedAt)}</dd>
              </div>
              <div>
                <dt className="muted">Registered</dt>
                <dd className="tabular-nums">{formatDate(device.createdAt)}</dd>
              </div>
              <div>
                <dt className="muted">Last changed</dt>
                <dd className="tabular-nums">{formatDate(device.updatedAt)}</dd>
              </div>
            </dl>
            <p className="muted mt-6 text-xs">
              Certificates for this device are issued in a later phase. This entry only records the registration.
            </p>
          </div>

          <div className="neu p-6">
            <h2 className="mb-4 text-lg font-bold">History</h2>
            {history.length === 0 ? (
              <p className="muted text-sm">No history yet.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {history.map((entry) => (
                  <li key={entry.id} className="border-t border-[var(--glass-border)] pt-3">
                    <span className="badge">{entry.action}</span>{" "}
                    <span className="muted tabular-nums">{formatDate(entry.createdAt)}</span>
                    <p className="mt-1">{entry.description}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <DeviceActions id={device.id} label={device.label} isActive={device.status === "ACTIVE"} />
      </section>
    </div>
  );
}
