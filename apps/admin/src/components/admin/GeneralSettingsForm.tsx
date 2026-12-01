"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export function GeneralSettingsForm({ systemName, institutionName }: { systemName: string; institutionName: string }) {
  const router = useRouter();
  const [name, setName] = useState(systemName);
  const [institution, setInstitution] = useState(institutionName);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    setError(null);
    setFieldErrors({});
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemName: name, institutionName: institution }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error?.message ?? "The settings could not be saved.");
        setFieldErrors(data?.error?.fields ?? {});
        return;
      }
      setMessage("Settings saved.");
      router.refresh();
    } catch {
      setError("Could not reach the server. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {message && <p role="status" className="rounded-[14px] bg-[color-mix(in_srgb,var(--success)_14%,transparent)] p-3 text-sm text-[var(--success)]">{message}</p>}
      {error && <p role="alert" className="alert">{error}</p>}
      <div>
        <label htmlFor="systemName" className="field-label">System name</label>
        <input id="systemName" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        {fieldErrors.systemName && <p className="field-error">{fieldErrors.systemName}</p>}
      </div>
      <div>
        <label htmlFor="institutionName" className="field-label">Institution name</label>
        <input id="institutionName" className="input" value={institution} onChange={(e) => setInstitution(e.target.value)} maxLength={120} />
        {fieldErrors.institutionName && <p className="field-error">{fieldErrors.institutionName}</p>}
      </div>
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving..." : "Save settings"}</button>
    </form>
  );
}
