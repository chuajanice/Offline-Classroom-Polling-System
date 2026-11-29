// Device enrollment (Phase 8b). The administrator creates a one-time code. A device
// uses it once to receive its certificate. The CA signing itself stays in
// device-certificate.service.ts.
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import {
  ENROLLMENT_CODE_LIFETIME_MINUTES,
  generateEnrollmentCode,
  hashEnrollmentCode,
  isWellFormedEnrollmentCode,
} from "../lib/enrollment-code";
import { recordAudit } from "./audit-log.service";
import { issueDeviceCertificate } from "./device-certificate.service";

/** Creates a fresh code for an active device. Earlier unused codes for the device are withdrawn. */
export async function createEnrollmentCode(admin: { id: number }, deviceId: number, options: { ip?: string | null } = {}) {
  const device = await prisma.registeredDevice.findUnique({ where: { id: deviceId }, select: { id: true, status: true, label: true } });
  if (!device) throw new AppError(404, "NOT_FOUND", "Device not found.");
  if (device.status !== "ACTIVE") throw new AppError(409, "DEVICE_INACTIVE", "Activate the device before creating an enrollment code.");

  const code = generateEnrollmentCode();
  const expiresAt = new Date(Date.now() + ENROLLMENT_CODE_LIFETIME_MINUTES * 60 * 1000);
  await prisma.$transaction([
    prisma.deviceEnrollmentCode.deleteMany({ where: { deviceId, usedAt: null } }),
    prisma.deviceEnrollmentCode.create({
      data: { deviceId, codeHash: hashEnrollmentCode(code), expiresAt, createdBy: admin.id },
    }),
  ]);

  await recordAudit({
    actorId: admin.id,
    actorRole: "SYSTEM_ADMIN",
    action: "ENROLLMENT_CODE_CREATED",
    resourceType: "RegisteredDevice",
    resourceId: String(deviceId),
    description: "Enrollment code created. It is valid for 15 minutes and can be used once.",
    ipAddress: options.ip ?? null,
  });
  return { code, expiresAt };
}

const INVALID = "This code is not valid, has expired, or was already used. Ask the administrator for a new code.";

/** Checks a code without using it. Used by the enrollment page before the device creates its key. */
export async function lookupEnrollmentCode(input: string) {
  if (!isWellFormedEnrollmentCode(input)) throw new AppError(400, "INVALID_CODE", INVALID);
  const row = await prisma.deviceEnrollmentCode.findUnique({
    where: { codeHash: hashEnrollmentCode(input) },
    select: { id: true, expiresAt: true, usedAt: true, device: { select: { id: true, label: true, deviceIdentifier: true, status: true } } },
  });
  if (!row || row.usedAt || row.expiresAt <= new Date() || row.device.status !== "ACTIVE") {
    throw new AppError(400, "INVALID_CODE", INVALID);
  }
  return { deviceId: row.device.id, label: row.device.label, deviceIdentifier: row.device.deviceIdentifier };
}

/**
 * Uses the code and issues the certificate. The code is consumed FIRST, atomically,
 * so two requests cannot both succeed with the same code. If the signing request
 * is then refused (for example a wrong name), the code is spent and a new one is needed.
 */
export async function completeEnrollment(input: { code: string; csrPem: string }, options: { ip?: string | null } = {}) {
  const found = await lookupEnrollmentCode(input.code);
  const row = await prisma.deviceEnrollmentCode.findUnique({
    where: { codeHash: hashEnrollmentCode(input.code) },
    select: { id: true, createdBy: true },
  });
  if (!row) throw new AppError(400, "INVALID_CODE", INVALID);

  const consumed = await prisma.deviceEnrollmentCode.updateMany({
    where: { id: row.id, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (consumed.count !== 1) throw new AppError(400, "INVALID_CODE", INVALID);

  const issued = await issueDeviceCertificate({ id: row.createdBy }, found.deviceId, input.csrPem, { ip: options.ip ?? null });

  await recordAudit({
    actorId: row.createdBy,
    actorRole: "SYSTEM_ADMIN",
    action: "DEVICE_ENROLLED",
    resourceType: "RegisteredDevice",
    resourceId: String(found.deviceId),
    description: "Device enrolled with its one-time code and received a certificate.",
    ipAddress: options.ip ?? null,
    metadata: { certificateId: issued.id },
  });

  return { certificatePem: issued.certificatePem, serialNumber: issued.serialNumber, expiresAt: issued.expiresAt, deviceIdentifier: found.deviceIdentifier, label: found.label };
}
