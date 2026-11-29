import { requireAdmin } from "@/lib/admin-session";
import { SECURITY_POLICY } from "@/lib/security-policy";
import { getGeneralSettings } from "@/services/system-settings.service";
import { GeneralSettingsForm } from "@/components/admin/GeneralSettingsForm";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireAdmin();
  const general = await getGeneralSettings();

  const policy: { label: string; value: string }[] = [
    { label: "Administrator session length", value: `${SECURITY_POLICY.sessionLifetimeHours} hours` },
    { label: "Idle sign-out", value: `${SECURITY_POLICY.idleTimeoutMinutes} minutes without activity` },
    { label: "Failed sign-ins per email", value: `${SECURITY_POLICY.failedLoginsPerEmail} within ${SECURITY_POLICY.loginWindowMinutes} minutes` },
    { label: "Failed sign-ins per computer", value: `${SECURITY_POLICY.failedLoginsPerAddress} within ${SECURITY_POLICY.loginWindowMinutes} minutes` },
    { label: "Minimum administrator password", value: `${SECURITY_POLICY.minimumAdminPasswordLength} characters` },
    { label: "Enrollment code validity", value: `${SECURITY_POLICY.enrollmentCodeMinutes} minutes, used once` },
    { label: "Device certificate validity", value: `${SECURITY_POLICY.deviceCertificateDays} days` },
  ];

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold">System settings</h1>
        <p className="muted mt-2">General details can be changed here. Security rules are fixed in the application.</p>
      </header>

      <section className="grid gap-6 xl:grid-cols-2">
        <div className="neu space-y-6 p-6">
          <h2 className="text-lg font-bold">General</h2>
          <GeneralSettingsForm systemName={general.systemName} institutionName={general.institutionName} />
        </div>

        <div className="neu space-y-4 p-6">
          <h2 className="text-lg font-bold">Security policy (read-only)</h2>
          <p className="muted text-sm">These values protect accounts and certificates. They can only be changed by updating the application.</p>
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
