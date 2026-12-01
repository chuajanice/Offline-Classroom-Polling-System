"use client";

import { useState, type FormEvent } from "react";

const MIN = 12;

export function PasswordChangeForm() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setError(null);
    setFieldErrors({});
    const local: Record<string, string> = {};
    if (newPassword.length < MIN) local.newPassword = `Use at least ${MIN} characters.`;
    if (newPassword !== confirmPassword) local.confirmPassword = "The two passwords do not match.";
    if (Object.keys(local).length) {
      setFieldErrors(local);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/admin/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error?.message ?? "The password could not be changed.");
        setFieldErrors(data?.error?.fields ?? {});
        return;
      }
      setMessage(
        data.otherSessionsEnded > 0
          ? `Password changed. ${data.otherSessionsEnded} other session${data.otherSessionsEnded === 1 ? " was" : "s were"} signed out.`
          : "Password changed.",
      );
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setError("Could not reach the server. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const field = (id: string, label: string, value: string, set: (v: string) => void, autoComplete: string, hint?: string) => (
    <div>
      <label htmlFor={id} className="field-label">{label}</label>
      <input id={id} type="password" className="input" value={value} onChange={(e) => set(e.target.value)} autoComplete={autoComplete} aria-invalid={Boolean(fieldErrors[id])} />
      {hint && !fieldErrors[id] && <p className="muted mt-1 text-xs">{hint}</p>}
      {fieldErrors[id] && <p className="field-error">{fieldErrors[id]}</p>}
    </div>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {message && <p role="status" className="rounded-[14px] bg-[color-mix(in_srgb,var(--success)_14%,transparent)] p-3 text-sm text-[var(--success)]">{message}</p>}
      {error && <p role="alert" className="alert">{error}</p>}
      {field("currentPassword", "Current password", currentPassword, setCurrentPassword, "current-password")}
      {field("newPassword", "New password", newPassword, setNewPassword, "new-password", `At least ${MIN} characters.`)}
      {field("confirmPassword", "Confirm new password", confirmPassword, setConfirmPassword, "new-password")}
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving..." : "Change password"}</button>
    </form>
  );
}
