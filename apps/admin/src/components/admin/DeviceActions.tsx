"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MonitorCheck, MonitorX } from "lucide-react";

type Props = { id: number; label: string; isActive: boolean };

export function DeviceActions({ id, label, isActive }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [reason, setReason] = useState("");

  async function call(url: string, body?: unknown) {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch(url, {
        method: "PATCH",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error?.message ?? "The action failed. Please try again.");
        return;
      }
      setMessage(isActive ? `${label} has been deactivated.` : `${label} has been activated.`);
      setDeactivating(false);
      setReason("");
      router.refresh();
    } catch {
      setError("Could not reach the server. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="glass self-start space-y-4 p-5" aria-label="Device actions">
      <h2 className="text-lg font-bold">Actions</h2>

      {message && (
        <p role="status" className="rounded-[14px] bg-[color-mix(in_srgb,var(--success)_14%,transparent)] p-3 text-sm text-[var(--success)]">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}

      {isActive ? (
        !deactivating ? (
          <button type="button" className="btn w-full" onClick={() => setDeactivating(true)} disabled={busy}>
            <MonitorX size={18} aria-hidden /> Deactivate device
          </button>
        ) : (
          <div className="neu space-y-3 p-4">
            <p className="text-sm font-semibold">Deactivate {label}?</p>
            <p className="muted text-xs">The registration stays on record. The owner can be given a new device later.</p>
            <label htmlFor="reason" className="field-label">
              Reason (recorded in the audit log)
            </label>
            <textarea id="reason" className="input min-h-24 py-3" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} />
            <div className="flex gap-3">
              <button
                type="button"
                className="btn btn-primary flex-1"
                disabled={busy || reason.trim().length < 5}
                onClick={() => call(`/api/admin/devices/${id}/deactivate`, { reason })}
              >
                Confirm
              </button>
              <button type="button" className="btn" onClick={() => setDeactivating(false)} disabled={busy}>
                Cancel
              </button>
            </div>
          </div>
        )
      ) : (
        <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={() => call(`/api/admin/devices/${id}/activate`)}>
          <MonitorCheck size={18} aria-hidden /> Activate device
        </button>
      )}
    </aside>
  );
}
