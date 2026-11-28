"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function CertificateRevokeButton({ id }: { id: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function revoke() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/certificates/${id}/revoke`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error?.message ?? "The certificate could not be revoked.");
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Could not reach the server. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="btn h-9 min-h-0 px-3 text-xs" onClick={() => setOpen(true)}>
        Revoke
      </button>
    );
  }

  return (
    <div className="space-y-2">
      <input
        className="input h-9 min-h-0 text-xs"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (5+ characters)"
        aria-label="Reason for revoking"
        maxLength={255}
      />
      {error && <p className="field-error">{error}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn btn-primary h-9 min-h-0 px-3 text-xs" disabled={busy || reason.trim().length < 5} onClick={revoke}>
          Confirm
        </button>
        <button type="button" className="btn h-9 min-h-0 px-3 text-xs" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </button>
      </div>
    </div>
  );
}
