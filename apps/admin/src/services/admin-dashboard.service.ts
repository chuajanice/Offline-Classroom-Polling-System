// Read-only data for the administrator dashboard. Only administrator-level
// facts are read here: instructor account counts, session counts, audit events
// and database health. Classroom, poll, participant and submission data is never
// queried by the administrator application.
import { prisma } from "../lib/prisma";
import { countActiveAdminSessions } from "./admin-auth.service";

export type DashboardData = {
  instructors: { total: number; active: number; inactive: number };
  activeAdminSessions: number;
  database: { connected: boolean };
  recentEvents: { id: number; action: string; description: string; actorRole: string; createdAt: Date }[];
  serverTime: Date;
};

export async function getDashboardData(now: Date = new Date()): Promise<DashboardData> {
  const [total, active, activeAdminSessions, recentEvents] = await Promise.all([
    prisma.adminInstructorSnapshot.count(),
    prisma.adminInstructorSnapshot.count({ where: { isActive: true } }),
    countActiveAdminSessions(now),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, action: true, description: true, actorRole: true, createdAt: true },
    }),
  ]);

  let connected = true;
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    connected = false;
  }

  return {
    instructors: { total, active, inactive: total - active },
    activeAdminSessions,
    database: { connected },
    recentEvents,
    serverTime: now,
  };
}
