"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Eye, EyeOff, UserPlus } from "lucide-react";

type FieldErrors = Partial<Record<"fullName" | "email" | "password" | "confirmPassword", string>>;

export function RegisterForm() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setFormError(null);
    setFieldErrors({});
    try {
      const response = await fetch("/api/admin/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, email, password, confirmPassword }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setFormError(data?.error?.message ?? "Registration failed. Please try again.");
        setFieldErrors(data?.error?.fields ?? {});
        setPassword("");
        setConfirmPassword("");
        return;
      }
      router.replace("/admin/dashboard");
      router.refresh();
    } catch {
      setFormError("Could not reach the server. Check the network connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {formError && <p role="alert" className="alert">{formError}</p>}

      <div>
        <label htmlFor="fullName" className="field-label">Full name</label>
        <input id="fullName" name="fullName" type="text" autoComplete="name" className="input" value={fullName}
          onChange={(event) => setFullName(event.target.value)} aria-invalid={Boolean(fieldErrors.fullName)}
          aria-describedby={fieldErrors.fullName ? "fullName-error" : undefined} required maxLength={120} />
        {fieldErrors.fullName && <p id="fullName-error" className="field-error">{fieldErrors.fullName}</p>}
      </div>

      <div>
        <label htmlFor="email" className="field-label">Email address</label>
        <input id="email" name="email" type="email" autoComplete="email" className="input" value={email}
          onChange={(event) => setEmail(event.target.value)} aria-invalid={Boolean(fieldErrors.email)}
          aria-describedby={fieldErrors.email ? "email-error" : undefined} required maxLength={150} />
        {fieldErrors.email && <p id="email-error" className="field-error">{fieldErrors.email}</p>}
      </div>

      {(["password", "confirmPassword"] as const).map((name) => (
        <div key={name}>
          <label htmlFor={name} className="field-label">{name === "password" ? "Password" : "Confirm password"}</label>
          <div className="relative">
            <input id={name} name={name} type={showPassword ? "text" : "password"}
              autoComplete="new-password" className="input pr-12"
              value={name === "password" ? password : confirmPassword}
              onChange={(event) => name === "password" ? setPassword(event.target.value) : setConfirmPassword(event.target.value)}
              aria-invalid={Boolean(fieldErrors[name])} aria-describedby={fieldErrors[name] ? `${name}-error` : undefined}
              required minLength={12} maxLength={128} />
            {name === "password" && (
              <button type="button" onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "Hide passwords" : "Show passwords"} aria-pressed={showPassword}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--text-muted)]">
                {showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            )}
          </div>
          {fieldErrors[name] && <p id={`${name}-error`} className="field-error">{fieldErrors[name]}</p>}
        </div>
      ))}

      <p className="text-xs text-[var(--text-muted)]">Use at least 12 characters.</p>
      <button type="submit" className="btn btn-primary w-full" disabled={pending}>
        <UserPlus size={18} aria-hidden />
        {pending ? "Creating account..." : "Create administrator"}
      </button>
      <p className="text-center text-sm text-[var(--text-muted)]">
        Already set up?{" "}
        <Link href="/admin/login" className="font-semibold text-[var(--accent)] underline underline-offset-4">Sign in</Link>
      </p>
    </form>
  );
}
