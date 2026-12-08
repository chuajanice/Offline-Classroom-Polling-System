"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Copy, KeyRound, Trash2, UserCheck, UserX } from "lucide-react";

const operationLabels = {
  ACTIVATE: "Activation",
  DEACTIVATE: "Deactivation",
  RESET_PASSWORD: "Password reset",
  DELETE: "Account deletion",
};

type Props = {
  id: number;
  fullName: string;
  isActive: boolean;
  pendingChange: { id: string; operation: keyof typeof operationLabels; exportedAt: Date | null } | null;
};

async function callApi(url: string, method: "PATCH" | "POST" | "DELETE", body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error?.message ?? "The action failed. Please try again.");
  }
  return data;
}

export function InstructorActions({ id, fullName, isActive, pendingChange }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [deactivating, setDeactivating] = useState(false);
  const [reason, setReason] = useState("");

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function run(task: () => Promise<void>, success: string) {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      await task();
      setMessage(success);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The action failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const activate = () =>
    run(async () => {
      await callApi(`/api/admin/instructors/${id}/activate`, "PATCH");
    }, "Activation queued.");

  const deactivate = () =>
    run(async () => {
      await callApi(`/api/admin/instructors/${id}/deactivate`, "PATCH", { reason });
      setDeactivating(false);
      setReason("");
    }, "Deactivation queued.");

  const resetPassword = () =>
    run(async () => {
      const data = await callApi(`/api/admin/instructors/${id}/reset-password`, "POST");
      setTemporaryPassword(data.temporaryPassword);
      setConfirmingReset(false);
    }, "Password reset queued. Share the temporary password privately after Docker applies it.");

  const removeAccount = () =>
    run(async () => {
      await callApi(`/api/admin/instructors/${id}`, "DELETE");
      setConfirmingDelete(false);
    }, "Account deletion queued.");

  const cancelChange = () => {
    if (!pendingChange) return;
    return run(async () => {
      await callApi(`/api/admin/instructors/${id}/pending-change/${pendingChange.id}`, "DELETE");
      setTemporaryPassword(null);
      setCopied(false);
    }, "Pending change cancelled.");
  };

  async function copyPassword() {
    if (!temporaryPassword) return;
    await navigator.clipboard.writeText(temporaryPassword).catch(() => undefined);
    setCopied(true);
  }

  function dismissPassword() {
    setTemporaryPassword(null);
    setCopied(false);
  }

  return (
    <aside className="glass self-start space-y-4 p-5" aria-label="Account actions">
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

      {pendingChange && (
        <div className="neu space-y-3 p-4">
          <p className="text-sm font-semibold">{operationLabels[pendingChange.operation]} pending</p>
          <p className="muted text-xs">
            {pendingChange.exportedAt
              ? "Apply the exported file on the Docker host, then pull again to confirm the result."
              : "Export your changes and apply the file on the Docker host to update Pollify."}
          </p>
          {!pendingChange.exportedAt && (
            <button type="button" className="btn w-full" onClick={cancelChange} disabled={busy}>
              Cancel pending change
            </button>
          )}
        </div>
      )}

      {!pendingChange && (isActive ? (
        <div className="space-y-3">
          {!deactivating ? (
            <button type="button" className="btn w-full" onClick={() => setDeactivating(true)} disabled={busy}>
              <UserX size={18} aria-hidden /> Deactivate account
            </button>
          ) : (
            <div className="neu space-y-3 p-4">
              <p className="text-sm font-semibold">Deactivate {fullName}?</p>
              <p className="muted text-xs">
                After the Docker host applies this change, the instructor loses access and their open sessions end.
              </p>
              <label htmlFor="reason" className="field-label">
                Reason (recorded in the audit log)
              </label>
              <textarea
                id="reason"
                className="input min-h-24 py-3"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={255}
              />
              <div className="flex gap-3">
                <button
                  type="button"
                  className="btn btn-primary flex-1"
                  onClick={deactivate}
                  disabled={busy || reason.trim().length < 5}
                >
                  Confirm deactivation
                </button>
                <button type="button" className="btn" onClick={() => setDeactivating(false)} disabled={busy}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <button type="button" className="btn btn-primary w-full" onClick={activate} disabled={busy}>
          <UserCheck size={18} aria-hidden /> Activate account
        </button>
      ))}

      <div className="space-y-3 border-t border-[var(--glass-border)] pt-6">
        <p className="text-sm font-semibold">Reset password</p>
        <p className="muted text-xs">
          The temporary password takes effect after the Docker host applies the reset.
        </p>
        {!pendingChange && !confirmingReset && !temporaryPassword && (
          <button type="button" className="btn w-full" onClick={() => setConfirmingReset(true)} disabled={busy}>
            <KeyRound size={18} aria-hidden /> Reset password
          </button>
        )}
        {!pendingChange && confirmingReset && (
          <div className="flex gap-3">
            <button type="button" className="btn btn-primary flex-1" onClick={resetPassword} disabled={busy}>
              Confirm reset
            </button>
            <button type="button" className="btn" onClick={() => setConfirmingReset(false)} disabled={busy}>
              Cancel
            </button>
          </div>
        )}
        {temporaryPassword && (
          <div className="neu space-y-3 p-4">
            <p className="text-xs font-semibold">Temporary password (shown once)</p>
            <code className="neu-inset block break-all p-3 text-sm">{temporaryPassword}</code>
            <div className="flex gap-3">
              <button type="button" className="btn flex-1" onClick={copyPassword}>
                <Copy size={16} aria-hidden /> {copied ? "Copied" : "Copy"}
              </button>
              <button type="button" className="btn flex-1" onClick={dismissPassword}>
                I have noted it
              </button>
            </div>
          </div>
        )}
      </div>
      {!pendingChange && !isActive && (
        <div className="space-y-3 border-t border-[var(--glass-border)] pt-6">
          {confirmingDelete ? (
            <div className="neu space-y-3 p-4">
              <p className="text-sm font-semibold">Permanently delete {fullName}?</p>
              <p className="muted text-xs">Accounts with classroom, retake, or legacy device records stay deactivated to preserve their history.</p>
              <div className="flex gap-3">
                <button type="button" className="btn flex-1" onClick={removeAccount} disabled={busy}>
                  Confirm deletion
                </button>
                <button type="button" className="btn" onClick={() => setConfirmingDelete(false)} disabled={busy}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn w-full" onClick={() => setConfirmingDelete(true)} disabled={busy}>
              <Trash2 size={18} aria-hidden /> Delete account
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
