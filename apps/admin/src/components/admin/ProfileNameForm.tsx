"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export function ProfileNameForm({ initialName }: { initialName: string }) {
  const router = useRouter();
  const [fullName, setFullName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch("/api/admin/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error?.fields?.fullName ?? data?.error?.message ?? "The name could not be saved.");
        return;
      }
      setMessage("Name saved.");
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
        <label htmlFor="fullName" className="field-label">Full name</label>
        <input id="fullName" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={120} />
      </div>
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving..." : "Save name"}</button>
    </form>
  );
}
