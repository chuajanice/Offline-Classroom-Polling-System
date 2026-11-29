import { readAdminSessionToken, requireAdmin } from "@/lib/admin-session";
import { getProfile, listOwnSessions } from "@/services/admin-profile.service";
import { ProfileNameForm } from "@/components/admin/ProfileNameForm";
import { PasswordChangeForm } from "@/components/admin/PasswordChangeForm";
import { SessionsPanel } from "@/components/admin/SessionsPanel";

export const dynamic = "force-dynamic";

function formatDate(value: Date | null): string {
  return value ? value.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }) : "Never";
}

export default async function ProfilePage() {
  const admin = await requireAdmin();
  const profile = await getProfile(admin.id);
  const sessions = await listOwnSessions(admin.id, await readAdminSessionToken());
  const otherCount = sessions.filter((s) => !s.current).length;

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold">My profile</h1>
        <p className="muted mt-2">Your name, password and where you are signed in.</p>
      </header>

      <section className="grid gap-6 xl:grid-cols-2">
        <div className="neu space-y-6 p-6">
          <h2 className="text-lg font-bold">Account</h2>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div><dt className="muted">Email</dt><dd>{profile?.email}</dd></div>
            <div><dt className="muted">Last sign-in</dt><dd className="tabular-nums">{formatDate(profile?.lastLoginAt ?? null)}</dd></div>
          </dl>
          <ProfileNameForm initialName={profile?.fullName ?? ""} />
        </div>

        <div className="neu space-y-6 p-6">
          <h2 className="text-lg font-bold">Change password</h2>
          <p className="muted text-sm">You must enter your current password. Other sessions of this account are signed out when you change it.</p>
          <PasswordChangeForm />
        </div>
      </section>

      <section className="neu space-y-4 p-6">
        <h2 className="text-lg font-bold">Active sessions</h2>
        {sessions.length === 0 ? (
          <p className="muted text-sm">No active sessions.</p>
        ) : (
          <ul className="space-y-3 text-sm">
            {sessions.map((s, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--glass-border)] pt-3">
                <span>
                  {s.current ? <span className="badge badge-ok">This session</span> : <span className="badge">Other session</span>}{" "}
                  <span className="muted tabular-nums">Started {formatDate(s.createdAt)}, last used {formatDate(s.lastUsedAt)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <SessionsPanel otherCount={otherCount} />
      </section>
    </div>
  );
}
