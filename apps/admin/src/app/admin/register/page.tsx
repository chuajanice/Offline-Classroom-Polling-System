import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/admin-session";
import { prisma } from "@/lib/prisma";
import { RegisterForm } from "./RegisterForm";

export default async function AdminRegisterPage() {
  if (await getCurrentAdmin()) redirect("/admin/dashboard");
  if ((await prisma.systemAdministrator.count()) > 0) redirect("/admin/login");

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="glass w-full max-w-md p-8">
        <div className="mb-8 text-center">
          <div className="neu mx-auto mb-4 flex h-16 w-16 items-center justify-center text-2xl font-bold text-[var(--accent)]">
            P
          </div>
          <h1 className="text-2xl font-bold">Create Administrator</h1>
          <p className="muted mt-2 text-sm">Set up the first account for this Pollify system.</p>
        </div>
        <RegisterForm />
        <p className="muted mt-6 text-center text-xs">
          This setup page is available only until the first administrator account is created.
        </p>
      </section>
    </main>
  );
}
