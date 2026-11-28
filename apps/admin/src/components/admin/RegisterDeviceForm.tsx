"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";

type InstructorOption = { id: number; fullName: string; email: string; isActive: boolean };
type FieldErrors = Partial<Record<"label" | "ownerType" | "studentReference" | "instructorId" | "verifiedInPerson", string>>;

export function RegisterDeviceForm({ instructors }: { instructors: InstructorOption[] }) {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [ownerType, setOwnerType] = useState<"STUDENT" | "INSTRUCTOR">("STUDENT");
  const [studentReference, setStudentReference] = useState("");
  const [instructorId, setInstructorId] = useState("");
  const [verifiedInPerson, setVerifiedInPerson] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setFieldErrors({});
    try {
      const response = await fetch("/api/admin/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label,
          ownerType,
          studentReference,
          instructorId: Number(instructorId || 0),
          verifiedInPerson,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error?.message ?? "The device could not be registered. Please try again.");
        setFieldErrors(data?.error?.fields ?? {});
        return;
      }
      router.push(`/admin/devices/${data.device.id}`);
      router.refresh();
    } catch {
      setError("Could not reach the server. Check the connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="neu max-w-2xl space-y-6 p-8">
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}

      <div>
        <label htmlFor="label" className="field-label">
          Device label
        </label>
        <input id="label" className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Lab PC 3" />
        {fieldErrors.label && <p className="field-error">{fieldErrors.label}</p>}
      </div>

      <fieldset>
        <legend className="field-label">Owner type</legend>
        <div className="flex gap-6 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name="ownerType" checked={ownerType === "STUDENT"} onChange={() => setOwnerType("STUDENT")} />
            Student device
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="ownerType" checked={ownerType === "INSTRUCTOR"} onChange={() => setOwnerType("INSTRUCTOR")} />
            Instructor device
          </label>
        </div>
      </fieldset>

      {ownerType === "STUDENT" ? (
        <div>
          <label htmlFor="studentReference" className="field-label">
            School student number
          </label>
          <input
            id="studentReference"
            className="input"
            value={studentReference}
            onChange={(e) => setStudentReference(e.target.value)}
            placeholder="As printed on the school ID"
            autoComplete="off"
          />
          <p className="muted mt-2 text-xs">Only the number is stored. No name is recorded here.</p>
          {fieldErrors.studentReference && <p className="field-error">{fieldErrors.studentReference}</p>}
        </div>
      ) : (
        <div>
          <label htmlFor="instructorId" className="field-label">
            Instructor
          </label>
          <select id="instructorId" className="input" value={instructorId} onChange={(e) => setInstructorId(e.target.value)}>
            <option value="">Choose an instructor</option>
            {instructors.map((instructor) => (
              <option key={instructor.id} value={instructor.id}>
                {instructor.fullName} ({instructor.email}){instructor.isActive ? "" : " - inactive"}
              </option>
            ))}
          </select>
          {instructors.length === 0 && <p className="muted mt-2 text-xs">No instructor accounts exist yet.</p>}
          {fieldErrors.instructorId && <p className="field-error">{fieldErrors.instructorId}</p>}
        </div>
      )}

      <div className="neu-inset flex gap-3 p-4">
        <input
          id="verifiedInPerson"
          type="checkbox"
          className="mt-1"
          checked={verifiedInPerson}
          onChange={(e) => setVerifiedInPerson(e.target.checked)}
          aria-describedby={fieldErrors.verifiedInPerson ? "verified-error" : undefined}
        />
        <label htmlFor="verifiedInPerson" className="text-sm">
          I checked this person's school ID in person and it matches the details above.
        </label>
      </div>
      {fieldErrors.verifiedInPerson && (
        <p id="verified-error" className="field-error">
          {fieldErrors.verifiedInPerson}
        </p>
      )}

      <button type="submit" className="btn btn-primary w-full" disabled={pending}>
        <ShieldCheck size={18} aria-hidden /> {pending ? "Registering..." : "Register device"}
      </button>
    </form>
  );
}
