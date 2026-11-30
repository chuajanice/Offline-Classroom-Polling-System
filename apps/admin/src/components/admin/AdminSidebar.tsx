"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Menu,
  Cpu,
  FileClock,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Settings,
  ShieldCheck,
  UserRound,
} from "lucide-react";

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard; ready: boolean };

const NAV: NavItem[] = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, ready: true },
  { href: "/admin/instructors", label: "Instructors", icon: GraduationCap, ready: true },
  { href: "/admin/devices", label: "Devices", icon: Cpu, ready: true },
  { href: "/admin/certificates", label: "Certificates", icon: ShieldCheck, ready: true },
  { href: "/admin/audit-logs", label: "Audit logs", icon: FileClock, ready: true },
  { href: "/admin/settings", label: "Settings", icon: Settings, ready: true },
  { href: "/admin/profile", label: "My profile", icon: UserRound, ready: true },
];

export function AdminSidebar({ adminName }: { adminName: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    await fetch("/api/admin/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/admin/login");
    router.refresh();
  }

  return (
    <aside
      className={`glass sticky top-4 m-4 flex h-[calc(100vh-2rem)] flex-col p-4 transition-[width] duration-200 ${
        collapsed ? "w-20" : "w-64"
      }`}
      aria-label="Administrator navigation"
    >
      <div className="mb-6 flex items-center justify-between gap-2">
        {!collapsed && <span className="truncate text-lg font-bold">Pollify Admin</span>}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--text)] transition-colors hover:bg-white/5"
        >
          <Menu size={22} strokeWidth={1.75} aria-hidden />
        </button>
      </div>

      <nav className="flex-1 space-y-2">
        {NAV.map(({ href, label, icon: Icon, ready }) => {
          const active = pathname === href;
          const classes = `flex items-center gap-3 rounded-[14px] px-3 py-3 text-sm font-semibold ${
            active ? "glass-pill text-[var(--text)]" : "text-[var(--text-muted)] hover:text-[var(--text)]"
          } ${ready ? "" : "opacity-60"}`;
          const content = (
            <>
              <Icon size={18} aria-hidden />
              {!collapsed && <span className="flex-1">{label}</span>}
              {!collapsed && !ready && <span className="badge">Soon</span>}
            </>
          );
          return ready ? (
            <Link key={href} href={href} className={classes} aria-current={active ? "page" : undefined} title={label}>
              {content}
            </Link>
          ) : (
            <span key={href} className={classes} title={`${label} (coming in a later phase)`} aria-disabled="true">
              {content}
            </span>
          );
        })}
      </nav>

      <div className="mt-4 space-y-3 border-t border-[var(--glass-border)] pt-4">
        {!collapsed && (
          <p className="muted truncate px-1 text-xs" title={adminName}>
            Signed in as <span className="font-semibold text-[var(--text)]">{adminName}</span>
          </p>
        )}
        <button type="button" onClick={signOut} disabled={signingOut} className="btn w-full" title="Sign out">
          <LogOut size={18} aria-hidden />
          {!collapsed && (signingOut ? "Signing out..." : "Sign out")}
        </button>
      </div>
    </aside>
  );
}
