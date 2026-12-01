// Removes specific TEST accounts by email, after exporting their details and audit history.
//
//   npm run accounts:remove -- --email name@example.com            (preview, changes nothing)
//   npm run accounts:remove -- --email a@x.com --email b@x.com --confirm
//
// Safety rules:
// - An instructor is removed only if they own no classrooms, devices or retake records.
// - An administrator is removed only if they created no devices, certificates, codes or settings,
//   and at least one OTHER active administrator remains.
// - Each account is exported to a CSV in AUDIT_EXPORT_DIR BEFORE it is removed. Password hashes are never exported.
// - If the export fails, that account is not removed.
// - Every removal is recorded in the audit log (ACCOUNT_REMOVED).
import "./load-env";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { prisma } from "../src/lib/prisma";
import { csvField, csvHeaderLine, csvRowLine } from "../src/lib/audit-export";
import { recordAudit } from "../src/services/audit-log.service";

function emailArgs(): string[] {
  const out: string[] = [];
  process.argv.forEach((arg, i) => {
    if (arg === "--email" && process.argv[i + 1]) out.push(process.argv[i + 1].trim().toLowerCase());
  });
  return [...new Set(out)];
}

type Plan = { label: string; blockers: string[]; account?: { type: "INSTRUCTOR" | "ADMIN"; id: number } };

async function planFor(email: string): Promise<Plan> {
  const instructor = await prisma.instructor.findUnique({ where: { email }, select: { id: true } });
  if (instructor) {
    const [classrooms, retakes, devices] = await Promise.all([
      prisma.classroom.count({ where: { instructorId: instructor.id } }),
      prisma.retakeAuthorization.count({ where: { authorizedBy: instructor.id } }),
      prisma.registeredDevice.count({ where: { instructorId: instructor.id } }),
    ]);
    const blockers: string[] = [];
    if (classrooms) blockers.push(`owns ${classrooms} classroom(s)`);
    if (retakes) blockers.push(`has ${retakes} retake record(s)`);
    if (devices) blockers.push(`has ${devices} registered device(s)`);
    return { label: `instructor ${email}`, blockers, account: { type: "INSTRUCTOR", id: instructor.id } };
  }

  const admin = await prisma.systemAdministrator.findUnique({ where: { email }, select: { id: true, isActive: true } });
  if (admin) {
    const [devices, certs, codes, settings, otherActive] = await Promise.all([
      prisma.registeredDevice.count({ where: { registeredBy: admin.id } }),
      prisma.deviceCertificate.count({ where: { issuedBy: admin.id } }),
      prisma.deviceEnrollmentCode.count({ where: { createdBy: admin.id } }),
      prisma.systemSetting.count({ where: { updatedBy: admin.id } }),
      prisma.systemAdministrator.count({ where: { isActive: true, NOT: { id: admin.id } } }),
    ]);
    const blockers: string[] = [];
    if (devices) blockers.push(`registered ${devices} device(s)`);
    if (certs) blockers.push(`issued ${certs} certificate(s)`);
    if (codes) blockers.push(`created ${codes} enrollment code(s)`);
    if (settings) blockers.push(`changed ${settings} setting(s)`);
    if (admin.isActive && otherActive === 0) blockers.push("is the only active administrator");
    return { label: `administrator ${email}`, blockers, account: { type: "ADMIN", id: admin.id } };
  }
  return { label: email, blockers: ["no account with this email"] };
}

async function exportAccount(type: "INSTRUCTOR" | "ADMIN", id: number, dir: string): Promise<string> {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = join(dir, `removed-account-${type.toLowerCase()}-${id}-${stamp}.csv`);
  const detail =
    type === "INSTRUCTOR"
      ? await prisma.instructor.findUnique({ where: { id }, select: { id: true, fullName: true, email: true, isActive: true, createdAt: true, lastLoginAt: true } })
      : await prisma.systemAdministrator.findUnique({ where: { id }, select: { id: true, fullName: true, email: true, isActive: true, createdAt: true, lastLoginAt: true } });
  const audit = await prisma.auditLog.findMany({
    where: { OR: [{ actorId: id, actorRole: type === "ADMIN" ? "SYSTEM_ADMIN" : "INSTRUCTOR" }, { resourceType: type === "ADMIN" ? "SystemAdministrator" : "Instructor", resourceId: String(id) }] },
    orderBy: { id: "asc" },
  });
  const accountLines = ["section,id,fullName,email,isActive,createdAt,lastLoginAt\r\n"];
  if (detail) {
    accountLines.push(
      ["account", detail.id, detail.fullName, detail.email, detail.isActive, detail.createdAt, detail.lastLoginAt].map(csvField).join(",") + "\r\n",
    );
  }
  writeFileSync(file, accountLines.join(""), { flag: "wx" });
  const { appendFileSync } = await import("node:fs");
  appendFileSync(file, "\r\n" + csvHeaderLine() + audit.map(csvRowLine).join(""));
  return file;
}

async function removeAccount(type: "INSTRUCTOR" | "ADMIN", id: number, exportFile: string, actorId: number | null) {
  if (type === "INSTRUCTOR") await prisma.instructor.delete({ where: { id } });
  else await prisma.systemAdministrator.delete({ where: { id } });
  await recordAudit({
    actorId,
    actorRole: "SYSTEM_ADMIN",
    action: "ACCOUNT_REMOVED",
    resourceType: type === "ADMIN" ? "SystemAdministrator" : "Instructor",
    resourceId: String(id),
    description: "Account removed from the command line after export.",
    metadata: { accountType: type, exportFile: exportFile.split(/[\\/]/).pop() ?? "" },
  });
}

async function main(): Promise<void> {
  const emails = emailArgs();
  const confirm = process.argv.includes("--confirm");
  if (emails.length === 0) {
    console.error("Give at least one email: npm run accounts:remove -- --email name@example.com");
    process.exitCode = 1;
    return;
  }

  let dir: string | undefined;
  if (confirm) {
    const exportDir = process.env.AUDIT_EXPORT_DIR;
    if (!exportDir) {
      console.error("Set AUDIT_EXPORT_DIR in apps\\admin\\.env first. Nothing was removed.");
      process.exitCode = 1;
      return;
    }
    dir = resolve(exportDir);
    mkdirSync(dir, { recursive: true });
    if (!statSync(dir).isDirectory()) {
      console.error("AUDIT_EXPORT_DIR is not a folder. Nothing was removed.");
      process.exitCode = 1;
      return;
    }
  }

  for (const email of emails) {
    const plan = await planFor(email);
    if (plan.blockers.length > 0 || !plan.account) {
      console.log(`SKIPPED ${plan.label}: ${plan.blockers.join("; ")}`);
      continue;
    }
    if (!confirm) {
      console.log(`WOULD REMOVE ${plan.label} (export first).`);
      continue;
    }
    try {
      const file = await exportAccount(plan.account.type, plan.account.id, dir!);
      await removeAccount(plan.account.type, plan.account.id, file, null);
      console.log(`REMOVED ${plan.label}. Exported to ${file}`);
    } catch (error) {
      console.log(`NOT REMOVED ${plan.label}: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }
  if (!confirm) console.log("Preview only. To export and remove, add --confirm.");
}

main()
  .catch((error) => {
    console.error("Removal failed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
