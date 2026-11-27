import { requireAdmin } from "@/lib/admin-session";
import { AdminSidebar } from "@/components/admin/AdminSidebar";

// Server-side guard for every page in the administrator panel. The proxy only
// redirects for convenience; this check is the one that counts.
export default async function AdminPanelLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const admin = await requireAdmin();

  return (
    <div className="flex min-h-screen">
      <AdminSidebar adminName={admin.fullName} />
      <main className="min-w-0 flex-1 p-4 pl-0 md:p-8 md:pl-0">{children}</main>
    </div>
  );
}
