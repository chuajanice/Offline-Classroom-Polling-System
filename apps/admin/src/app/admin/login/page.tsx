import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/admin-session";
import { LoginForm } from "./LoginForm";
import { prisma } from "@/lib/prisma";
import Link from "next/link";

export default async function AdminLoginPage() {
  if (await getCurrentAdmin()) redirect("/admin/dashboard");
  const setupAvailable = (await prisma.systemAdministrator.count()) === 0;

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="glass w-full max-w-md p-8">
        <div className="mb-8 text-center">
          <div className="neu mx-auto mb-4 flex h-16 w-16 items-center justify-center text-2xl font-bold text-[var(--accent)]">
            P
          </div>
          <h1 className="text-2xl font-bold">Pollify Administrator</h1>
          <p className="muted mt-2 text-sm">Sign in to manage the platform.</p>
        </div>
        <LoginForm />
        {setupAvailable && (
          <p className="muted mt-5 text-center text-sm">
            First-time setup?{" "}
            <Link href="/admin/register" className="font-semibold text-[var(--accent)] underline underline-offset-4">
              Register the administrator
            </Link>
          </p>
        )}
        <p className="muted mt-6 text-center text-xs">
          Access is limited to approved network addresses. Sessions expire after 4 hours.
        </p>
      </section>
    </main>
  );
}
