import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/admin-session";
import { parseIdParam } from "@/lib/validation";
import { getInstructorDetail } from "@/services/instructor-management.service";
import { InstructorActions } from "@/components/admin/InstructorActions";

export const dynamic = "force-dynamic";

function formatDate(value: Date | null): string {
  return value ? value.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }) : "Never";
}

export default async function InstructorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();

  let id: number;
  try {
    id = parseIdParam((await params).id);
  } catch {
    notFound();
  }
  const instructor = await getInstructorDetail(id);
  if (!instructor) notFound();

  return (
    <div className="space-y-8">
      <Link href="/admin/instructors" className="muted inline-flex items-center gap-2 text-sm font-semibold">
        <ArrowLeft size={16} aria-hidden /> Back to instructors
      </Link>

      <header>
        <h1 className="text-3xl font-bold">{instructor.fullName}</h1>
        <p className="muted mt-2">{instructor.email}</p>
      </header>

      <section className="grid gap-6 xl:grid-cols-3">
        <div className="neu p-6 xl:col-span-2">
          <h2 className="mb-4 text-lg font-bold">Account</h2>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="muted">Account ID</dt>
              <dd className="font-semibold tabular-nums">{instructor.id}</dd>
            </div>
            <div>
              <dt className="muted">Status</dt>
              <dd>
                <span className={`badge ${instructor.isActive ? "badge-ok" : "badge-bad"}`}>
                  {instructor.isActive ? "Active" : "Inactive"}
                </span>
              </dd>
            </div>
            <div>
              <dt className="muted">Registered</dt>
              <dd className="tabular-nums">{formatDate(instructor.createdAt)}</dd>
            </div>
            <div>
              <dt className="muted">Last login</dt>
              <dd className="tabular-nums">{formatDate(instructor.lastLoginAt)}</dd>
            </div>
            <div>
              <dt className="muted">Password change required</dt>
              <dd>{instructor.mustChangePassword ? "Yes, at next sign-in" : "No"}</dd>
            </div>
            <div>
              <dt className="muted">Classrooms owned</dt>
              <dd className="tabular-nums">{instructor.classroomCount}</dd>
            </div>
            <div>
              <dt className="muted">Open sessions</dt>
              <dd className="tabular-nums">{instructor.activeSessions}</dd>
            </div>
          </dl>
          <p className="muted mt-6 text-xs">
            Classroom names, activities, questions and student responses are not shown to administrators.
          </p>
        </div>

        <InstructorActions
          id={instructor.id}
          fullName={instructor.fullName}
          isActive={instructor.isActive}
          pendingChange={instructor.pendingChange}
        />
      </section>
    </div>
  );
}
