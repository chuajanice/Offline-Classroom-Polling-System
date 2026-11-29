// General system settings (name, institution). Security policy is NOT here: see lib/security-policy.ts.
import { prisma } from "../lib/prisma";
import type { z } from "zod";
import type { generalSettingsSchema } from "../lib/validation";
import { recordAudit } from "./audit-log.service";

export const GENERAL_DEFAULTS = { systemName: "Pollify", institutionName: "" } as const;
const KEYS = { systemName: "general.systemName", institutionName: "general.institutionName" } as const;

export async function getGeneralSettings() {
  const rows = await prisma.systemSetting.findMany({ where: { key: { in: Object.values(KEYS) } }, select: { key: true, value: true } });
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  return {
    systemName: byKey.get(KEYS.systemName) ?? GENERAL_DEFAULTS.systemName,
    institutionName: byKey.get(KEYS.institutionName) ?? GENERAL_DEFAULTS.institutionName,
  };
}

export async function updateGeneralSettings(
  admin: { id: number },
  input: z.infer<typeof generalSettingsSchema>,
  options: { ip?: string | null } = {},
) {
  const entries = [
    [KEYS.systemName, input.systemName],
    [KEYS.institutionName, input.institutionName],
  ] as const;
  await prisma.$transaction(
    entries.map(([key, value]) =>
      prisma.systemSetting.upsert({
        where: { key },
        create: { key, value, updatedBy: admin.id },
        update: { value, updatedBy: admin.id },
      }),
    ),
  );
  await recordAudit({
    actorId: admin.id,
    actorRole: "SYSTEM_ADMIN",
    action: "SETTINGS_UPDATED",
    resourceType: "SystemSetting",
    description: "General settings updated.",
    ipAddress: options.ip ?? null,
    metadata: { keys: entries.map(([key]) => key).join(",") },
  });
  return getGeneralSettings();
}
