"use client";

import { useState } from "react";
import { KeyRound } from "lucide-react";

export function EnrollmentCodePanel({ deviceId, isActive }: { deviceId: number; isActive: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/devices/${deviceId}/enrollment-codes`, { method: "POST" });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error?.message ?? "The code could not be created.");
        return;
      }
      setCode(data);
    } catch {
      setError("Could not reach the server. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="neu space-y-4 p-6">
      <div>
        <h2 className="text-lg font-bold">Enrollment code</h2>
        <p className="muted mt-1 text-sm">
          A one-time code lets this device receive its certificate. The device enters it on the classroom site's enrollment
          page. It is valid for 15 minutes and works once.
        </p>
      </div>

      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}

      {!isActive ? (
        <p className="muted text-sm">Activate this device before creating a code.</p>
      ) : (
        <button type="button" className="btn btn-primary w-full" onClick={create} disabled={busy}>
          <KeyRound size={18} aria-hidden /> {busy ? "Creating..." : "Create enrollment code"}
        </button>
      )}

      {code && (
        <div className="neu-inset space-y-2 p-4 text-center">
          <p className="muted text-xs">Enter this code on the device (shown once):</p>
          <p className="font-mono text-2xl font-bold tracking-widest">{code.code}</p>
          <p className="muted text-xs">Expires at {new Date(code.expiresAt).toLocaleTimeString("en-PH")}</p>
        </div>
      )}
    </div>
  );
}
