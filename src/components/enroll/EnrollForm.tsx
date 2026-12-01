"use client";

import { useEffect, useState, type FormEvent } from "react";
import { canCreateDeviceKey, createKeyAndRequest, loadIdentity, saveIdentity } from "@/lib/device-identity";

type Step = "checking" | "code" | "working" | "done" | "unsupported";

export function EnrollForm() {
  const [step, setStep] = useState<Step>("checking");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enrolledAs, setEnrolledAs] = useState<string | null>(null);

  useEffect(() => {
    if (!canCreateDeviceKey()) {
      setStep("unsupported");
      return;
    }
    loadIdentity()
      .then((identity) => {
        setEnrolledAs(identity?.label ?? null);
        setStep("code");
      })
      .catch(() => setStep("code"));
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setStep("working");
    try {
      const lookup = await fetch("/api/enroll/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const found = await lookup.json().catch(() => null);
      if (!lookup.ok) throw new Error(found?.error?.message ?? "The code could not be checked.");

      // The key is created here, in this browser. Only the signing request leaves.
      const { privateKey, csrPem } = await createKeyAndRequest(found.deviceIdentifier);

      const complete = await fetch("/api/enroll/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, csrPem }),
      });
      const issued = await complete.json().catch(() => null);
      if (!complete.ok) throw new Error(issued?.error?.message ?? "Enrollment failed. Ask for a new code.");

      await saveIdentity({
        privateKey,
        certificatePem: issued.certificatePem,
        deviceIdentifier: found.deviceIdentifier,
        label: found.label,
        enrolledAt: new Date().toISOString(),
      });
      setEnrolledAs(found.label);
      setCode("");
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enrollment failed. Please try again.");
      setStep("code");
    }
  }

  if (step === "checking") return <p className="text-sm text-gray-600">Checking this browser...</p>;

  if (step === "unsupported") {
    return (
      <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
        This browser cannot create a device key. Open the site over https in a current browser.
      </p>
    );
  }

  if (step === "done") {
    return (
      <p role="status" className="rounded-lg bg-green-50 p-4 text-sm text-green-800">
        This device is enrolled as <strong>{enrolledAs}</strong>. Its key stays in this browser.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {enrolledAs && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          This browser is already enrolled as {enrolledAs}. Enrolling again replaces it.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <div>
        <label htmlFor="code" className="block text-sm font-semibold">
          Enrollment code
        </label>
        <input
          id="code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="XXXXX-XXXXX"
          autoComplete="off"
          spellCheck={false}
          className="mt-1 w-full rounded-lg border px-3 py-2 font-mono tracking-widest"
          required
        />
        <p className="mt-1 text-xs text-gray-500">Ask the administrator for the code. It works once and expires after 15 minutes.</p>
      </div>
      <button type="submit" disabled={step === "working"} className="w-full rounded-lg bg-green-700 px-4 py-2.5 font-semibold text-white disabled:opacity-60">
        {step === "working" ? "Enrolling..." : "Enroll this device"}
      </button>
    </form>
  );
}
