import { Activity, Database, GraduationCap, Users, Clock } from "lucide-react";
import { requireAdmin } from "@/lib/admin-session";
import { getDashboardData } from "@/services/admin-dashboard.service";
import { StatCard } from "@/components/admin/StatCard";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const admin = await requireAdmin();
  const data = await getDashboardData();

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold">Welcome, {admin.fullName}</h1>
        <p className="muted mt-2">Overview of instructor accounts and platform health.</p>
      </header>

      <section aria-labelledby="stats-heading" className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <h2 id="stats-heading" className="sr-only">
          Summary
        </h2>
        <StatCard label="Total instructors" value={data.instructors.total} icon={<GraduationCap size={22} />} />
        <StatCard label="Active instructors" value={data.instructors.active} icon={<Users size={22} />} />
        <StatCard label="Inactive instructors" value={data.instructors.inactive} icon={<Users size={22} />} />
        <StatCard label="Active admin sessions" value={data.activeAdminSessions} icon={<Activity size={22} />} />
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <div className="neu p-6 xl:col-span-2">
          <h2 className="mb-4 text-lg font-bold">Recent administrator and security events</h2>
          {data.recentEvents.length === 0 ? (
            <p className="muted text-sm">No events recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="muted">
                  <tr>
                    <th className="pb-3 font-semibold">When</th>
                    <th className="pb-3 font-semibold">Event</th>
                    <th className="pb-3 font-semibold">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentEvents.map((event) => (
                    <tr key={event.id} className="border-t border-[var(--glass-border)]">
                      <td className="whitespace-nowrap py-3 pr-4 tabular-nums muted">
                        {event.createdAt.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="badge">{event.action}</span>
                      </td>
                      <td className="py-3">{event.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="neu p-6">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold">
              <Database size={18} aria-hidden /> System status
            </h2>
            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <dt className="muted">Database</dt>
                <dd>
                  <span className={`badge ${data.database.connected ? "badge-ok" : "badge-bad"}`}>
                    {data.database.connected ? "Connected" : "Unavailable"}
                  </span>
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="muted">Application</dt>
                <dd>
                  <span className="badge badge-ok">Running</span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="muted flex items-center gap-1">
                  <Clock size={14} aria-hidden /> Server time
                </dt>
                <dd className="tabular-nums">{data.serverTime.toLocaleString("en-PH")}</dd>
              </div>
            </dl>
          </div>

          <div className="glass p-6 text-sm">
            <h2 className="mb-2 font-bold">Coming in later phases</h2>
            <p className="muted">
              Device registration, certificate management, full audit log search and settings are not built yet.
              Their counts will appear here once those modules exist.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
