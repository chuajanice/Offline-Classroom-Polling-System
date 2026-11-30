// Removes audit records older than the retention period, AFTER saving them to a CSV file.
//
//   cd apps\admin
//   npm run audit:purge                 -> shows what would be removed (changes nothing)
//   npm run audit:purge -- --confirm    -> exports the old records, then removes them
//
// Options:  --days 7 (default 7)
// The export folder comes from AUDIT_EXPORT_DIR in apps\admin\.env (outside the repository).
// If the export cannot be written, nothing is removed. Each purge is recorded in the audit log.
import "./load-env";
import { mkdirSync, statSync, writeFileSync, appendFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { prisma } from "../src/lib/prisma";
import { csvHeaderLine, csvRowLine } from "../src/lib/audit-export";
import { recordAudit } from "../src/services/audit-log.service";

const DEFAULT_DAYS = 7;
const BATCH = 1000;

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const confirm = process.argv.includes("--confirm");
  const days = Number(argValue("--days") ?? DEFAULT_DAYS);
  if (!Number.isInteger(days) || days < 1 || days > 3650) {
    console.error("--days must be a whole number between 1 and 3650.");
    process.exitCode = 1;
    return;
  }
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const where = { createdAt: { lt: cutoff } };

  const count = await prisma.auditLog.count({ where });
  console.log(`Retention: ${days} days. Entries older than ${cutoff.toLocaleString("en-PH")}: ${count}`);
  if (count === 0) {
    console.log("Nothing to remove.");
    return;
  }
  if (!confirm) {
    console.log("Dry run. Nothing was changed. To export and remove these entries, run:");
    console.log("  npm run audit:purge -- --confirm");
    return;
  }

  const exportDir = process.env.AUDIT_EXPORT_DIR;
  if (!exportDir) {
    console.error("Set AUDIT_EXPORT_DIR in apps\\admin\\.env (a folder outside the repository). Nothing was removed.");
    process.exitCode = 1;
    return;
  }
  const dir = resolve(exportDir);
  mkdirSync(dir, { recursive: true });
  if (!statSync(dir).isDirectory()) {
    console.error("AUDIT_EXPORT_DIR is not a folder. Nothing was removed.");
    process.exitCode = 1;
    return;
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = join(dir, `audit-export-${stamp}.csv`);
  // 'wx' refuses to overwrite an existing file.
  writeFileSync(file, csvHeaderLine(), { flag: "wx" });

  let exported = 0;
  let removed = 0;
  for (;;) {
    const batch = await prisma.auditLog.findMany({ where, orderBy: { id: "asc" }, take: BATCH });
    if (batch.length === 0) break;
    // Export this batch first. If writing fails, the error stops the run before anything is removed.
    appendFileSync(file, batch.map(csvRowLine).join(""));
    exported += batch.length;
    const result = await prisma.auditLog.deleteMany({
      where: { id: { in: batch.map((b) => b.id) }, createdAt: { lt: cutoff } },
    });
    removed += result.count;
  }

  await recordAudit({
    actorRole: "SYSTEM_ADMIN",
    action: "AUDIT_PURGED",
    resourceType: "AuditLog",
    description: `Audit log purge run from the command line. Records older than ${days} days were exported and removed.`,
    metadata: { retentionDays: days, exported, removed, cutoff: cutoff.toISOString() },
  });

  console.log(`Exported ${exported} entries to ${file}`);
  console.log(`Removed ${removed} entries. A purge record was added to the audit log.`);
}

main()
  .catch((error) => {
    console.error("Audit purge failed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
