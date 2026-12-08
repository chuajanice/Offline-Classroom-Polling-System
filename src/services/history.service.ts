import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { syncScheduledSessions } from "./schedule.service";

export async function listSessionHistory(
  instructorId: number,
  filters: { archived: boolean; activityId?: number; query?: string },
  now = new Date(),
) {
  await syncScheduledSessions(now, instructorId);
  return prisma.activity.findMany({
    where: {
      classroom: { instructorId },
      status: "CLOSED",
      archivedAt: filters.archived ? { not: null } : null,
      AND: [
        ...(filters.activityId ? [{ OR: [{ id: filters.activityId }, { templateActivityId: filters.activityId }] }] : []),
        ...(filters.query ? [{
          OR: [
            { title: { contains: filters.query } },
            { sectionLabel: { contains: filters.query } },
            { sessionCode: { contains: filters.query } },
            { classroom: { classroomName: { contains: filters.query } } },
          ],
        }] : []),
      ],
    },
    orderBy: [{ closedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      title: true,
      sectionLabel: true,
      sessionCode: true,
      openedAt: true,
      closedAt: true,
      archivedAt: true,
      classroom: { select: { classroomName: true } },
      _count: { select: { participants: true } },
    },
  });
}

export async function getSessionParticipant(instructorId: number, activityId: number, participantId: number) {
  const participant = await prisma.participant.findFirst({
    where: { id: participantId, activityId, activity: { status: "CLOSED", classroom: { instructorId } } },
    select: {
      displayName: true,
      studentId: true,
      joinedAt: true,
      activity: {
        select: {
          title: true,
          questions: { orderBy: { position: "asc" }, select: { id: true, position: true, questionText: true, points: true } },
        },
      },
      submissions: {
        orderBy: { attemptNumber: "asc" },
        select: {
          attemptNumber: true,
          score: true,
          maxScore: true,
          submittedAt: true,
          answers: {
            select: { questionId: true, isCorrect: true, awardedPoints: true, choice: { select: { choiceText: true } } },
          },
        },
      },
    },
  });
  if (!participant) throw new AppError(404, "NOT_FOUND", "We could not find that session participant.");
  return participant;
}
