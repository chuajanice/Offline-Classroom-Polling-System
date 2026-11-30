// CSV helpers for exporting audit records before they are purged. Pure, no database access.
const HEADER = ["id", "createdAt", "actorId", "actorRole", "action", "resourceType", "resourceId", "description", "ipAddress", "metadata"];

/** Quotes a value when needed and doubles embedded quotes (RFC 4180). */
export function csvField(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = value instanceof Date ? value.toISOString() : typeof value === "object" ? JSON.stringify(value) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvHeaderLine(): string {
  return HEADER.join(",") + "\r\n";
}

export function csvRowLine(entry: {
  id: number;
  createdAt: Date;
  actorId: number | null;
  actorRole: string;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  description: string;
  ipAddress: string | null;
  metadata: unknown;
}): string {
  return [
    entry.id,
    entry.createdAt,
    entry.actorId,
    entry.actorRole,
    entry.action,
    entry.resourceType,
    entry.resourceId,
    entry.description,
    entry.ipAddress,
    entry.metadata,
  ]
    .map(csvField)
    .join(",") + "\r\n";
}
