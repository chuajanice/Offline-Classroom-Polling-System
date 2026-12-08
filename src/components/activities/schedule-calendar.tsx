"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, GripVertical } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { ACTIVITY_LIMITS } from "@/lib/activity-rules";
import type { ActivitySummaryDto } from "@/lib/dto-types";
import { requestJson } from "@/lib/request-json";
import { formatSessionHours, schoolDateKey, schoolMinute } from "@/lib/schedule-dates";
import { cn } from "@/lib/utils";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const activityDragType = "application/x-pollify-activity";
const monthLabel = new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
const dayLabel = new Intl.DateTimeFormat("en-PH", { dateStyle: "full", timeZone: "UTC" });

type ActivityCard = {
  id: number;
  title: string;
  classroomName: string;
  studentCapacity: number | null;
  start: number;
  end: number;
};

type CalendarSession = ActivitySummaryDto & { participantCount: number };

function sessionTitle(session: CalendarSession) {
  return `${session.title} · ${session.sectionLabel ?? `Session #${session.id}`}`;
}

function sessionLabel(session: CalendarSession, now: number) {
  if (session.archivedAt || session.classroomArchived) return "Archived";
  if (session.status === "OPEN") return "Open";
  if (session.status === "CLOSED") return "Closed";
  if (session.closesAt && Date.parse(session.closesAt) <= now) return "Missed";
  return "Scheduled";
}

export function ScheduleCalendar({ activities, sessions, month, today, previous, next, serverNow }: {
  activities: ActivityCard[];
  sessions: CalendarSession[];
  month: string;
  today: string;
  previous: string;
  next: string;
  serverNow: number;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [sectionLabel, setSectionLabel] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [viewDate, setViewDate] = useState<string | null>(null);
  const [cancel, setCancel] = useState<CalendarSession | null>(null);
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const calendarHeading = useRef<HTMLHeadingElement>(null);

  const byDate = new Map<string, CalendarSession[]>();
  for (const session of sessions) {
    if (!session.opensAt) continue;
    const date = schoolDateKey(new Date(session.opensAt));
    const day = byDate.get(date) ?? [];
    day.push(session);
    byDate.set(date, day);
  }
  const selectedActivity = activities.find((activity) => activity.id === selected);
  const currentDate = viewDate?.startsWith(month) ? viewDate : today.startsWith(month) ? today : `${month}-01`;
  const currentSessions = byDate.get(currentDate) ?? [];
  const [year, monthNumber] = month.split("-").map(Number);
  const monthFirst = new Date(Date.UTC(year, monthNumber - 1, 1));
  const firstWeekday = monthFirst.getUTCDay();
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const dayCells = Math.ceil((firstWeekday + days) / 7) * 7;

  const canChange = sessions.some((session) =>
    !session.archivedAt && !session.classroomArchived &&
    (session.status === "OPEN" || (session.status === "DRAFT" && Date.parse(session.closesAt!) > serverNow)),
  );
  useEffect(() => {
    if (!canChange) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible" && !writing.current) router.refresh();
    }, 8000);
    return () => window.clearInterval(interval);
  }, [canChange, router]);

  async function place(activityId: number, date: string) {
    if (writing.current || !activities.some((activity) => activity.id === activityId)) return;
    writing.current = true;
    setBusy(true);
    const result = await requestJson("POST", "/api/schedule", { activityId, date, sectionLabel });
    writing.current = false;
    setBusy(false);
    if (!result.ok) {
      toast({ variant: "error", title: "Could not schedule the session", description: result.error.message });
      return;
    }
    setViewDate(date);
    setSelected(null);
    setSectionLabel("");
    toast({ title: "Session scheduled", description: "The join code will appear when it opens." });
    router.refresh();
  }

  async function cancelSession() {
    if (!cancel || writing.current) return;
    writing.current = true;
    setBusy(true);
    const result = await requestJson("DELETE", `/api/schedule/${cancel.id}`);
    writing.current = false;
    setBusy(false);
    if (!result.ok) {
      toast({ variant: "error", title: "Could not cancel the session", description: result.error.message });
      router.refresh();
      return;
    }
    setCancel(null);
    toast({ title: "Session cancelled" });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Schedule</h1>
        <p className="text-sm text-muted-foreground">Place published activities on the calendar. All times are in Manila time.</p>
      </header>

      <Card className="gap-0 overflow-hidden py-0">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div>
            <h2 ref={calendarHeading} tabIndex={-1} className="text-lg font-semibold">{monthLabel.format(monthFirst)}</h2>
            {selectedActivity && (
              <p className="text-sm text-primary" role="status">Choose a date for {selectedActivity.title}.</p>
            )}
          </div>
          <nav className="flex items-center gap-2" aria-label="Calendar months">
            <Link href={`/schedule?month=${previous}`} aria-label="Previous month"
              className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
              <ChevronLeft aria-hidden="true" />
            </Link>
            <Link href="/schedule" className={buttonVariants({ variant: "outline", size: "sm" })}>Today</Link>
            <Link href={`/schedule?month=${next}`} aria-label="Next month"
              className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
              <ChevronRight aria-hidden="true" />
            </Link>
          </nav>
        </CardHeader>

        <div className="grid grid-cols-7 border-y bg-muted/40 text-center text-xs font-medium text-muted-foreground">
          {weekdays.map((day) => <div key={day} className="py-2">{day}</div>)}
        </div>

        <div className="grid grid-cols-7">
          {Array.from({ length: dayCells }, (_, index) => {
            const day = index - firstWeekday + 1;
            if (day < 1 || day > days) return <div key={index} aria-hidden="true" className="border-b border-r bg-muted/25" />;
            const date = `${month}-${String(day).padStart(2, "0")}`;
            const daySessions = byDate.get(date) ?? [];
            const canPlace = date >= today && !busy;
            return (
              <div key={date} className={cn(
                "min-h-16 min-w-0 border-b border-r p-0.5 last:border-r-0 sm:min-h-24 sm:p-1",
                date === currentDate && "bg-primary/5",
                dropTarget === date && "bg-primary/15 ring-1 ring-inset ring-primary",
              )}
                onDragOver={(event) => {
                  if (!canPlace || !event.dataTransfer.types.includes(activityDragType)) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "copy";
                  if (dropTarget !== date) setDropTarget(date);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget(null);
                }}
                onDrop={(event) => {
                  if (!canPlace || !event.dataTransfer.types.includes(activityDragType)) return;
                  event.preventDefault();
                  const activityId = Number(event.dataTransfer.getData(activityDragType));
                  setDropTarget(null);
                  void place(activityId, date);
                }}>
                <button
                  type="button"
                  aria-label={`${dayLabel.format(new Date(`${date}T00:00:00Z`))}, ${daySessions.length} sessions`}
                  aria-current={date === today ? "date" : undefined}
                  aria-pressed={date === currentDate}
                  onClick={() => {
                    setViewDate(date);
                    if (selectedActivity && canPlace) void place(selectedActivity.id, date);
                  }}
                  className={cn(
                    "w-full rounded p-1 text-left text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
                    date === today && "font-semibold text-primary",
                  )}>
                  {day}
                  {daySessions.length > 0 && <span className="ml-1 text-xs text-muted-foreground sm:hidden">·{daySessions.length}</span>}
                </button>
                <ul className="hidden space-y-1 sm:block">
                  {daySessions.slice(0, 3).map((session) => (
                    <li key={session.id}>
                      <Link href={`/activities/${session.id}`} title={sessionTitle(session)}
                        className="block truncate rounded bg-primary/10 px-1.5 py-1 text-xs text-foreground hover:underline">
                        {sessionTitle(session)}
                      </Link>
                    </li>
                  ))}
                  {daySessions.length > 3 && <li className="px-1.5 text-xs text-muted-foreground">+{daySessions.length - 3} more</li>}
                </ul>
              </div>
            );
          })}
        </div>

        <CardContent className="space-y-3 py-4">
          <h3 className="font-semibold">{dayLabel.format(new Date(`${currentDate}T00:00:00Z`))}</h3>
          {currentSessions.length === 0 && <p className="text-sm text-muted-foreground">No scheduled sessions.</p>}
          {currentSessions.map((session) => {
            const status = sessionLabel(session, serverNow);
            const hours = formatSessionHours(schoolMinute(new Date(session.opensAt!)), schoolMinute(new Date(session.closesAt!)));
            return (
              <div key={session.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
                <div className="min-w-0">
                  <Link href={`/activities/${session.id}`} className="font-medium hover:underline">{sessionTitle(session)}</Link>
                  <p className="text-xs text-muted-foreground">{session.classroomName} · {hours} · {session.participantCount}{session.studentCapacity === null ? "" : `/${session.studentCapacity}`} students</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={status === "Open" ? "published" : "draft"}>{status}</Badge>
                  {status === "Open" && session.sessionCode && <span className="rounded bg-primary/10 px-2 py-1 font-mono text-sm text-primary">{session.sessionCode}</span>}
                  {(status === "Open" || status === "Closed") && (
                    <Link href={`/activities/${session.id}/results`} className={buttonVariants({ variant: "outline", size: "sm" })}>Results</Link>
                  )}
                  {status === "Scheduled" && Date.parse(session.opensAt!) > serverNow && (
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => setCancel(session)}>Cancel session</Button>
                  )}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <section aria-labelledby="published-activities" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="published-activities" className="text-lg font-semibold">Published activities</h2>
            <p className="text-sm text-muted-foreground">Drag a card to a date, or use Choose dates. You can place activities in the same time slot.</p>
          </div>
          {activities.length > 0 && (
            <div className="space-y-1">
              <Label htmlFor="section-label">Section name (optional)</Label>
              <Input id="section-label" value={sectionLabel} disabled={busy}
                onChange={(event) => setSectionLabel(event.target.value)}
                maxLength={ACTIVITY_LIMITS.SECTION_LABEL_MAX} placeholder="e.g. Section A" />
            </div>
          )}
        </div>
        {activities.length === 0 && <p className="text-sm text-muted-foreground">Publish an activity with session hours to schedule it.</p>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {activities.map((activity) => (
            <Card
              key={activity.id}
              size="sm"
              draggable={!busy}
              className={cn("cursor-grab active:cursor-grabbing", selected === activity.id && "ring-2 ring-primary")}
              onDragStart={(event) => {
                event.dataTransfer.setData(activityDragType, String(activity.id));
                event.dataTransfer.effectAllowed = "copy";
                setDragging(true);
              }}
              onDragEnd={() => { setDragging(false); setDropTarget(null); }}>
              <CardHeader>
                <CardTitle className="flex items-start gap-2">
                  <GripVertical aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  <Link href={`/activities/${activity.id}`} className="hover:underline">{activity.title}</Link>
                </CardTitle>
                <CardDescription>{activity.classroomName} · {formatSessionHours(activity.start, activity.end)}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">{activity.studentCapacity === null ? "No student limit" : `${activity.studentCapacity} students per session`}</span>
                <Button variant="outline" size="sm" disabled={busy || dragging} aria-pressed={selected === activity.id}
                  onClick={() => {
                    if (selected === activity.id) setSelected(null);
                    else {
                      setSelected(activity.id);
                      calendarHeading.current?.focus();
                    }
                  }}>
                  {selected === activity.id ? "Deselect" : "Choose dates"}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <ConfirmDialog open={cancel !== null} onOpenChange={(open) => { if (!open) setCancel(null); }}
        title="Cancel this scheduled session?" description={cancel ? `${sessionTitle(cancel)} will be removed from the calendar.` : ""}
        confirmLabel="Cancel session" pending={busy} onConfirm={cancelSession} />
    </div>
  );
}
