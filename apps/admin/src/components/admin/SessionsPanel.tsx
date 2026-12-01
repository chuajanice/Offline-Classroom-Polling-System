"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function SessionsPanel({ otherCount }: { otherCount: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function endOthers() {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch("/api/admin/profile/sessions", { method: "POST" });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error?.message ?? "The sessions could not be ended.");
        return;
      }
      setMessage(`${data.sessionsEnded} other session${data.sessionsEnded === 1 ? " was" : "s were"} signed out.`);
      router.refresh();
    } catch {
      setError("Could not reach the server. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {message && <p role="status" className="text-sm text-[var(--success)]">{message}</p>}
      {error && <p role="alert" className="alert">{error}</p>}
      <button type="button" className="btn w-full" onClick={endOthers} disabled={busy || otherCount === 0}>
        {otherCount === 0 ? "No other sessions" : `Sign out ${otherCount} other session${otherCount === 1 ? "" : "s"}`}
      </button>
    </div>
  );
}
