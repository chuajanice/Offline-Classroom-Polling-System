import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { activityHours, schoolSessionWindow } from "@/lib/schedule-dates";
import { questionCreateData, toSummary } from "./activity.service";
import { closeIfDeadlinePassed, lockActivity, openScheduledSession } from "./lifecycle";
import { finalizeActivityTimeouts } from "./student.service";

export async function scheduleSession(instructorId: number, activityId: number, date: string, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    await lockActivity(tx, activityId);
    const template = await tx.activity.findFirst({
      where: {
        id: activityId,
        templateActivityId: null,
        archivedAt: null,
        publishedAt: { not: null },
        classroom: { instructorId, archivedAt: null },
      },
      include: {
        questions: { orderBy: { position: "asc" }, include: { choices: { orderBy: { position: "asc" } } } },
      },
    });
    if (!template) throw new AppError(404, "NOT_FOUND", "Choose a published activity from an active classroom.");
    const hours = activityHours({
      ...template, opensAt: template.scheduledOpensAt, closesAt: template.scheduledClosesAt,
    });
    if (!hours) throw new AppError(409, "NO_SESSION_HOURS", "Set the activity's opening and closing times first.");

    const { opensAt, closesAt } = schoolSessionWindow(date, hours.start, hours.end);
    if (!Number.isFinite(opensAt.getTime()) || opensAt < now || opensAt.getUTCFullYear() > 9998) {
      throw new AppError(400, "PAST_SESSION", "Choose a date when the activity's opening time is still ahead.");
    }
    const conflict = await tx.activity.findFirst({
      where: { templateActivityId: activityId, scheduledOpensAt: { lt: closesAt }, scheduledClosesAt: { gt: opensAt } },
      select: { id: true },
    });
    if (conflict) throw new AppError(409, "SESSION_OVERLAP", "This activity already has a session during those hours.");

    // Each occurrence owns its question version, participants and results.
    return tx.activity.create({
      data: {
        templateActivityId: activityId,
        classroomId: template.classroomId,
        title: template.title,
        instructions: template.instructions,
        publishedAt: template.publishedAt,
        scheduledOpensAt: opensAt,
        scheduledClosesAt: closesAt,
        studentCapacity: template.studentCapacity,
        durationMinutes: template.durationMinutes,
        maxAttempts: template.maxAttempts,
        questions: { create: questionCreateData(template.questions) },
      },
      select: { id: true },
    });
  });
}

export async function cancelScheduledSession(instructorId: number, id: number, now = new Date()) {
  const result = await prisma.activity.deleteMany({
    where: {
      id,
      templateActivityId: { not: null },
      status: "DRAFT",
      scheduledOpensAt: { gt: now },
      classroom: { instructorId },
    },
  });
  if (result.count !== 1) {
    throw new AppError(409, "SESSION_UNAVAILABLE", "Only an upcoming session can be cancelled.");
  }
}

export async function syncScheduledSessions(now = new Date(), instructorId?: number) {
  const owned = instructorId === undefined ? {} : { classroom: { instructorId } };
  const [due, expired] = await Promise.all([
    prisma.activity.findMany({
      where: {
        status: "DRAFT", archivedAt: null, templateActivityId: { not: null },
        classroom: { instructorId, archivedAt: null },
        scheduledOpensAt: { lte: now }, scheduledClosesAt: { gt: now },
      },
      select: { id: true },
    }),
    prisma.activity.findMany({
      where: {
        ...owned,
        archivedAt: null,
        templateActivityId: { not: null },
        scheduledClosesAt: { lte: now },
        OR: [
          { status: "OPEN" },
          {
            status: "CLOSED",
            closedAt: { equals: prisma.activity.fields.scheduledClosesAt },
            // A student request can close the session before this worker finalizes the other attempts.
            participants: {
              some: {
                OR: [1, 2].map((attemptNumber) => ({
                  attemptStarts: { some: { attemptNumber } },
                  submissions: { none: { attemptNumber } },
                })),
              },
            },
          },
        ],
      },
      select: { id: true, durationMinutes: true, scheduledClosesAt: true },
    }),
  ]);
  for (const session of due) await openScheduledSession(session.id, now);
  for (const session of expired) {
    await closeIfDeadlinePassed(session.id, now);
    await finalizeActivityTimeouts(session, now);
  }
}

export async function getSchedule(instructorId: number, start: Date, end: Date, now = new Date()) {
  await syncScheduledSessions(now, instructorId);
  const [published, sessions] = await Promise.all([
    prisma.activity.findMany({
      where: {
        classroom: { instructorId, archivedAt: null }, archivedAt: null,
        publishedAt: { not: null }, templateActivityId: null,
      },
      select: {
        id: true, title: true, studentCapacity: true, sessionStartMinute: true, sessionEndMinute: true,
        scheduledOpensAt: true, scheduledClosesAt: true, classroom: { select: { classroomName: true } },
      },
      orderBy: { title: "asc" },
    }),
    prisma.activity.findMany({
      where: {
        classroom: { instructorId }, templateActivityId: { not: null },
        scheduledOpensAt: { gte: start, lt: end },
      },
      include: {
        classroom: { select: { classroomName: true, archivedAt: true } },
        _count: { select: { questions: true, participants: true } },
      },
      orderBy: { scheduledOpensAt: "asc" },
    }),
  ]);

  const activities = published.flatMap((activity) => {
    const hours = activityHours({
      ...activity, opensAt: activity.scheduledOpensAt, closesAt: activity.scheduledClosesAt,
    });
    return hours ? [{
      id: activity.id, title: activity.title, classroomName: activity.classroom.classroomName,
      studentCapacity: activity.studentCapacity, ...hours,
    }] : [];
  });
  return {
    activities,
    sessions: sessions.map((row) => ({ ...toSummary(row), participantCount: row._count.participants })),
  };
}
