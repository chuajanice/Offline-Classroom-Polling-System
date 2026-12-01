// Append-only audit trail for administrator actions and security events.
//
// RULE: never pass passwords, password hashes, session tokens, private keys or
// certificate private material here. Metadata is limited to short, simple
// values so that secrets cannot be stored by accident.
import { prisma } from "../lib/prisma";
import type { AuditLogQuery } from "../lib/validation";

export type ActorRole = "SYSTEM_ADMIN" | "INSTRUCTOR" | "STUDENT" | "ANONYMOUS";

export type AuditEntry = {
  actorId?: number | null;
  actorRole: ActorRole;
  action: string;
  resourceType?: string;
  resourceId?: string;
  description: string;
  ipAddress?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
};

const SECRET_KEY_PATTERN = /pass|token|secret|key|hash|cookie/i;

/** Drops any metadata key that looks like it could carry a secret. */
function safeMetadata(metadata: AuditEntry["metadata"]): Record<string, string | number | boolean | null> | undefined {
  if (!metadata) return undefined;
  const cleaned: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (SECRET_KEY_PATTERN.test(key)) continue;
    cleaned[key] = typeof value === "string" ? value.slice(0, 200) : value;
  }
  return cleaned;
}

/** Writes one audit row. Failures are logged but never block the action being audited. */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: entry.actorId ?? null,
        actorRole: entry.actorRole,
        action: entry.action,
        resourceType: entry.resourceType ?? null,
        resourceId: entry.resourceId ?? null,
        description: entry.description.slice(0, 255),
        ipAddress: entry.ipAddress ? entry.ipAddress.slice(0, 45) : null,
        metadata: safeMetadata(entry.metadata) ?? undefined,
      },
    });
  } catch (error) {
    const e = error as { name?: unknown; code?: unknown };
    console.error("Audit log write failed:", { name: e?.name, code: e?.code, action: entry.action });
  }
}

const AUDIT_PAGE_SIZE = 25;

/**
 * Read-only audit trail for the administrator console. Filters by event name and
 * by date (inclusive, in the server's local time zone).
 */
export async function listAuditLogs(query: AuditLogQuery) {
  const createdAt: { gte?: Date; lt?: Date } = {};
  if (query.from) createdAt.gte = new Date(`${query.from}T00:00:00`);
  if (query.to) {
    const end = new Date(`${query.to}T00:00:00`);
    end.setDate(end.getDate() + 1);
    createdAt.lt = end;
  }
  const where = {
    ...(query.action ? { action: query.action } : {}),
    ...(Object.keys(createdAt).length > 0 ? { createdAt } : {}),
  };

  const [total, items] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
      select: {
        id: true,
        actorId: true,
        actorRole: true,
        action: true,
        resourceType: true,
        resourceId: true,
        description: true,
        ipAddress: true,
        metadata: true,
        createdAt: true,
      },
    }),
  ]);

  return {
    items,
    total,
    page: query.page,
    pageSize: AUDIT_PAGE_SIZE,
    pageCount: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)),
  };
}
