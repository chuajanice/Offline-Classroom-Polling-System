import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ActivityActions } from "@/components/activities/activity-actions";
import { toPositiveId } from "@/lib/builder-validation";
import { formatSessionHours, schoolDateKey, schoolMinute, SCHOOL_TIME_ZONE } from "@/lib/schedule-dates";
import { formatDateTime } from "@/lib/format";
import { orNotFound } from "@/lib/page-helpers";
import { requireInstructor } from "@/lib/session";
import { getActivity } from "@/services/activity.service";
import { notFound } from "next/navigation";
import { ChevronLeft, CircleCheck } from "lucide-react";

export const metadata = { title: "Activity" };

export default async function ActivityDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const instructor = await requireInstructor();
  const id = toPositiveId((await params).id);
  if (id === null) notFound();
  const activity = await orNotFound(getActivity(instructor.id, id));

  const calendarTemplate = activity.templateActivityId === null && activity.sessionStartMinute !== null;
  const scheduledSession = activity.templateActivityId !== null;
  const hours = activity.sessionStartMinute !== null && activity.sessionEndMinute !== null
    ? formatSessionHours(activity.sessionStartMinute, activity.sessionEndMinute)
    : null;
  const sessionDate = scheduledSession && activity.opensAt ? schoolDateKey(new Date(activity.opensAt)) : null;
  const sessionTime = scheduledSession && activity.opensAt && activity.closesAt
    ? formatSessionHours(schoolMinute(new Date(activity.opensAt)), schoolMinute(new Date(activity.closesAt)))
    : null;
  const scheduleLabel = calendarTemplate
    ? hours
    : sessionDate && sessionTime ? `${sessionDate}, ${sessionTime}` : null;

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link href="/activities" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground hover:underline">
          <ChevronLeft aria-hidden="true" className="size-4" />
          All activities
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold">{activity.title}</h1>
              <Badge variant={activity.isPublished ? "published" : "draft"}>
                {scheduledSession ? (activity.status === "DRAFT" ? "Scheduled session" : activity.status === "OPEN" ? "Open session" : "Closed session") : activity.isPublished ? "Published" : "Draft"}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">{activity.classroomName}</p>
          </div>
          <ActivityActions
            activityId={activity.id}
            status={activity.status}
            isPublished={activity.isPublished}
            isArchived={activity.archivedAt !== null}
            classroomArchived={activity.classroomArchived}
            participantCount={activity.participantCount}
            calendarTemplate={calendarTemplate}
            scheduledSession={scheduledSession}
          />
        </div>
        {activity.status === "DRAFT" && activity.isPublished && !scheduledSession && (
          <p className="text-sm text-muted-foreground">
            Saving changes to a published activity returns it to draft, so you will need to publish it again.
          </p>
        )}
        {activity.archivedAt && (
          <p className="rounded-lg bg-muted p-3 text-sm">
            This activity is archived. It keeps its questions and history, and cannot accept sessions until restored.
          </p>
        )}
        {activity.status === "OPEN" && activity.sessionCode && (
          <div className="rounded-xl bg-primary/10 p-4 ring-1 ring-primary/30">
            <p className="text-sm text-muted-foreground">Session code (students join at /join)</p>
            <p className="mt-1 font-mono text-3xl font-semibold tracking-[0.25em] text-primary" data-testid="session-code">
              {activity.sessionCode}
            </p>
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {scheduleLabel ? (
          <Card size="sm">
            <CardHeader><CardDescription>Availability · {SCHOOL_TIME_ZONE}</CardDescription></CardHeader>
            <CardContent className="font-medium">{scheduleLabel}</CardContent>
          </Card>
        ) : (
          <>
            <Card size="sm">
              <CardHeader><CardDescription>Opens</CardDescription></CardHeader>
              <CardContent className="font-medium">{formatDateTime(activity.opensAt)}</CardContent>
            </Card>
            <Card size="sm">
              <CardHeader><CardDescription>Closes</CardDescription></CardHeader>
              <CardContent className="font-medium">{formatDateTime(activity.closesAt)}</CardContent>
            </Card>
          </>
        )}
        <Card size="sm">
          <CardHeader><CardDescription>Students</CardDescription></CardHeader>
          <CardContent className="font-medium">
            {scheduledSession && `${activity.participantCount} / `}
            {activity.studentCapacity ?? "No limit"}
          </CardContent>
        </Card>
        <Card size="sm">
          <CardHeader><CardDescription>Answering time per attempt</CardDescription></CardHeader>
          <CardContent className="font-medium">
            {activity.durationMinutes === null ? "No separate limit" : `${activity.durationMinutes} min`}
          </CardContent>
        </Card>
        <Card size="sm">
          <CardHeader><CardDescription>Attempts</CardDescription></CardHeader>
          <CardContent className="font-medium">
            {activity.maxAttempts === 2 ? "2 (one retake)" : "1"}
          </CardContent>
        </Card>
      </div>

      {activity.instructions && (
        <Card>
          <CardHeader><CardTitle>Instructions</CardTitle></CardHeader>
          <CardContent className="whitespace-pre-line text-sm">{activity.instructions}</CardContent>
        </Card>
      )}

      <section aria-labelledby="qs" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="qs" className="text-lg font-semibold">
            Questions ({activity.questions.length})
          </h2>
          {activity.status === "DRAFT" && !activity.archivedAt && !scheduledSession && (
            <Link href={`/activities/${activity.id}/edit`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Edit questions
            </Link>
          )}
        </div>
        {activity.questions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No questions yet.</p>
        ) : (
          activity.questions.map((q) => (
            <Card key={q.id} size="sm">
              <CardHeader>
                <CardTitle className="text-base">
                  {q.position}. {q.questionText}
                </CardTitle>
                <CardDescription>{q.points} {q.points === 1 ? "point" : "points"}</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-1 text-sm">
                  {q.choices.map((c) => (
                    <li key={c.id} className={c.isCorrect ? "font-medium text-emerald-700" : "text-muted-foreground"}>
                      {String.fromCharCode(64 + c.position)}. {c.choiceText || <em>(empty)</em>}
                      {c.isCorrect && (
                        <span className="ml-2 inline-flex items-center gap-1 align-middle text-xs">
                          <CircleCheck aria-hidden="true" className="size-3.5" />
                          correct answer
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))
        )}
      </section>
    </div>
  );
}
