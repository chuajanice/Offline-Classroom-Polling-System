// Deadline handling shared by instructor and student code paths.
// Kept in its own module so activity.service and session.service can both use
// it without importing each other.
import { prisma } from "@/lib/prisma";
import { isUniqueViolation } from "@/lib/errors";
import { generateSessionCode } from "@/lib/session-code";

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Serializes changes to one activity or session. */
export async function lockActivity(tx: Tx, activityId: number): Promise<void> {
  await tx.$queryRaw`SELECT id FROM activities WHERE id = ${activityId} FOR UPDATE`;
}

export async function openScheduledSession(id: number, now: Date): Promise<boolean> {
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const result = await prisma.activity.updateMany({
        where: {
          id,
          templateActivityId: { not: null },
          status: "DRAFT",
          archivedAt: null,
          publishedAt: { not: null },
          classroom: { archivedAt: null },
          scheduledOpensAt: { lte: now },
          scheduledClosesAt: { gt: now },
        },
        data: {
          status: "OPEN",
          sessionCode: generateSessionCode(),
          openedAt: new Date(Math.floor(now.getTime() / 1000) * 1000),
        },
      });
      return result.count === 1;
    } catch (error) {
      if (!isUniqueViolation(error) || attempt === 5) throw error;
    }
  }
  return false;
}

/**
 * If an OPEN activity has passed its scheduled closing time, close it now.
 * The closing time is recorded as closed_at (when it actually ended). Safe to
 * call repeatedly and from concurrent requests: the conditional update only
 * succeeds once.
 */
export async function closeIfDeadlinePassed(activityId: number, now: Date = new Date()): Promise<boolean> {
  const row = await prisma.activity.findUnique({
    where: { id: activityId },
    select: { status: true, scheduledClosesAt: true },
  });
  if (!row || row.status !== "OPEN" || !row.scheduledClosesAt) return false;
  if (now.getTime() < row.scheduledClosesAt.getTime()) return false;

  const result = await prisma.activity.updateMany({
    where: { id: activityId, status: "OPEN" },
    data: { status: "CLOSED", closedAt: row.scheduledClosesAt },
  });
  return result.count === 1;
}
