// Append-only audit trail for administrator actions and security events.
//
// RULE: never pass passwords, password hashes, session tokens, private keys or
// certificate private material here. Metadata is limited to short, simple
// values so that secrets cannot be stored by accident.
import { prisma } from "../lib/prisma";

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
