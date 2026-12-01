import type { ReactNode } from "react";

type StatCardProps = {
  label: string;
  value: ReactNode;
  hint?: string;
  icon: ReactNode;
};

export function StatCard({ label, value, hint, icon }: StatCardProps) {
  return (
    <article className="neu p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="muted text-sm font-semibold">{label}</p>
          <p className="mt-2 text-3xl font-bold tabular-nums">{value}</p>
          {hint && <p className="muted mt-1 text-xs">{hint}</p>}
        </div>
        <div className="neu-inset flex h-12 w-12 shrink-0 items-center justify-center text-[var(--accent)]" aria-hidden>
          {icon}
        </div>
      </div>
    </article>
  );
}
