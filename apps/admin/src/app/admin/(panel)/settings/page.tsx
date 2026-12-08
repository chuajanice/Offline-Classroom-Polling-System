import { requireAdmin } from "@/lib/admin-session";
import { SECURITY_POLICY } from "@/lib/security-policy";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireAdmin();

  const policy: { label: string; value: string }[] = [
    { label: "Administrator session length", value: `${SECURITY_POLICY.sessionLifetimeHours} hours` },
    { label: "Idle sign-out", value: `${SECURITY_POLICY.idleTimeoutMinutes} minutes without activity` },
    { label: "Failed sign-ins per email", value: `${SECURITY_POLICY.failedLoginsPerEmail} within ${SECURITY_POLICY.loginWindowMinutes} minutes` },
    { label: "Failed sign-ins per computer", value: `${SECURITY_POLICY.failedLoginsPerAddress} within ${SECURITY_POLICY.loginWindowMinutes} minutes` },
    { label: "Minimum administrator password", value: `${SECURITY_POLICY.minimumAdminPasswordLength} characters` },
  ];

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold">Account security</h1>
        <p className="muted mt-2">Review the rules for administrator sign-in and sessions.</p>
      </header>

      <section className="max-w-3xl">
        <div className="neu space-y-4 p-6">
          <h2 className="text-lg font-bold">Security policy (read-only)</h2>
          <p className="muted text-sm">These rules are fixed in the application.</p>
          <dl className="space-y-3 text-sm">
            {policy.map((row) => (
              <div key={row.label} className="flex justify-between gap-4 border-t border-[var(--glass-border)] pt-3">
                <dt className="muted">{row.label}</dt>
                <dd className="text-right font-semibold">{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  );
}
