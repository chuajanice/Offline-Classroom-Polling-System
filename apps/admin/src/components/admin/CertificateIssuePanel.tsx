"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FilePlus2 } from "lucide-react";

export function CertificateIssuePanel({ deviceId, isActive }: { deviceId: number; isActive: boolean }) {
  const router = useRouter();
  const [csrPem, setCsrPem] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<{ serialNumber: string; expiresAt: string; certificatePem: string } | null>(null);

  async function issue() {
    setBusy(true);
    setError(null);
    setIssued(null);
    try {
      const response = await fetch(`/api/admin/devices/${deviceId}/certificates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csrPem }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error?.message ?? "The certificate could not be issued. Please try again.");
        return;
      }
      setIssued(data);
      setCsrPem("");
      router.refresh();
    } catch {
      setError("Could not reach the server. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!isActive) {
    return (
      <div className="neu p-6 text-sm">
        <h2 className="mb-2 text-lg font-bold">Issue a certificate</h2>
        <p className="muted">Activate this device before a certificate can be issued for it.</p>
      </div>
    );
  }

  return (
    <div className="neu space-y-4 p-6">
      <div>
        <h2 className="text-lg font-bold">Issue a certificate</h2>
        <p className="muted mt-1 text-sm">
          Paste the device's certificate signing request (CSR). Its name must match this device's identifier. The
          certificate is valid for one year, and any earlier certificate for this device is revoked.
        </p>
      </div>

      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}

      <label htmlFor="csr" className="field-label">
        Certificate signing request
      </label>
      <textarea
        id="csr"
        className="input min-h-40 py-3 font-mono text-xs"
        value={csrPem}
        onChange={(e) => setCsrPem(e.target.value)}
        placeholder="-----BEGIN CERTIFICATE REQUEST-----"
        spellCheck={false}
      />
      <button type="button" className="btn btn-primary w-full" onClick={issue} disabled={busy || csrPem.trim().length === 0}>
        <FilePlus2 size={18} aria-hidden /> {busy ? "Issuing..." : "Issue certificate"}
      </button>

      {issued && (
        <div className="neu-inset space-y-3 p-4 text-sm">
          <p className="font-semibold">Certificate issued. Serial {issued.serialNumber}, valid until {new Date(issued.expiresAt).toLocaleDateString("en-PH")}.</p>
          <p className="muted text-xs">The certificate below is public. Install it on the device as shown in the device's setup notes.</p>
          <code className="block max-h-48 overflow-auto break-all whitespace-pre-wrap text-xs">{issued.certificatePem}</code>
        </div>
      )}
    </div>
  );
}
