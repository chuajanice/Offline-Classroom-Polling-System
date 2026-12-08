import Link from "next/link";
import { SessionRecordActions } from "@/components/activities/session-record-actions";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toPositiveId } from "@/lib/builder-validation";
import { formatDateTime } from "@/lib/format";
import { SCHOOL_TIME_ZONE } from "@/lib/schedule-dates";
import { requireInstructor } from "@/lib/session";
import { listSessionHistory } from "@/services/history.service";

export const metadata = { title: "Session history" };

export default async function SessionHistoryPage({ searchParams }: {
  searchParams: Promise<{ archived?: string; activityId?: string; q?: string }>;
}) {
  const instructor = await requireInstructor();
  const params = await searchParams;
  const archived = params.archived === "1";
  const activityId = typeof params.activityId === "string" ? toPositiveId(params.activityId) ?? undefined : undefined;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 150) : "";
  const sessions = await listSessionHistory(instructor.id, { archived, activityId, query });
  const tabHref = (showArchived: boolean) => {
    const search = new URLSearchParams();
    if (showArchived) search.set("archived", "1");
    if (activityId) search.set("activityId", String(activityId));
    if (query) search.set("q", query);
    return search.size ? `/history?${search}` : "/history";
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Session history</h1>
        <p className="text-sm text-muted-foreground">Review each closed run, including repeat sessions of the same activity. Times are in Manila time.</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Session history views" className="flex flex-wrap gap-2">
          <Link href={tabHref(false)} aria-current={!archived ? "page" : undefined}
            className={buttonVariants({ variant: archived ? "outline" : "default" })}>Closed sessions</Link>
          <Link href={tabHref(true)} aria-current={archived ? "page" : undefined}
            className={buttonVariants({ variant: archived ? "default" : "outline" })}>Archived sessions</Link>
          {activityId && <Link href={archived ? "/history?archived=1" : "/history"}
            className={buttonVariants({ variant: "ghost" })}>Show all activities</Link>}
        </nav>
        <form action="/history" className="flex w-full gap-2 sm:w-auto">
          {archived && <input type="hidden" name="archived" value="1" />}
          {activityId && <input type="hidden" name="activityId" value={activityId} />}
          <Input type="search" name="q" aria-label="Search sessions" placeholder="Activity, section, or code"
            defaultValue={query} maxLength={150} />
          <Button type="submit" variant="outline">Search</Button>
        </form>
      </div>

      {sessions.length === 0 ? (
        <Card><CardContent className="py-9 text-center text-sm text-muted-foreground">
          {query ? "No sessions match your search." : archived ? "No archived sessions." : "No closed sessions yet."}
        </CardContent></Card>
      ) : (
        <ul className="grid gap-3">
          {sessions.map((session) => (
            <li key={session.id}>
              <Card size="sm">
                <CardContent className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/activities/${session.id}/results`} className="font-semibold hover:underline">{session.title}{session.sectionLabel && ` · ${session.sectionLabel}`}</Link>
                      <Badge variant="outline">{archived ? "Archived" : "Closed"}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {session.classroom.classroomName} · {session._count.participants} {session._count.participants === 1 ? "participant" : "participants"}
                      {session.sessionCode && <> · Code <span className="font-mono">{session.sessionCode}</span></>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Opened {formatDateTime(session.openedAt?.toISOString() ?? null, SCHOOL_TIME_ZONE)}
                      {" · "}Closed {formatDateTime(session.closedAt?.toISOString() ?? null, SCHOOL_TIME_ZONE)}
                      {session.archivedAt && <> · Archived {formatDateTime(session.archivedAt.toISOString(), SCHOOL_TIME_ZONE)}</>}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/activities/${session.id}/results`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                      View record
                    </Link>
                    <SessionRecordActions activityId={session.id} archived={archived} />
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
