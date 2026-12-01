// Device certificates (Phase 8, part a): issuing, listing, replacing and revoking.
//
// Security rules enforced here:
// - Only ACTIVE, registered devices get a certificate.
// - The request must be a valid, self-signed P-256 signing request (proof that the
//   requester holds the private key), and its name (CN) must equal the device's
//   registered identifier. A request cannot name a different device.
// - The CA private key is used in memory only. It is never returned, logged or stored.
// - Issuing a new certificate for a device revokes its previous one in the same transaction.
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { DEVICE_CERT_LIFETIME_DAYS, loadDeviceCa, signDeviceCertificate, x509 } from "../lib/device-ca";
import type { CertificateListQuery } from "../lib/validation";
import { recordAudit } from "./audit-log.service";

const PAGE_SIZE = 20;

function caDirectory(): string {
  // resolve() accepts both relative folders and absolute Windows paths such as C:\PollifyCA.
  return resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DEVICE_CA_DIR ?? "ca");
}

/** Expiry is computed from the date, not stored, so the status is always current. */
export function effectiveStatus(cert: { status: string; expiresAt: Date }, now: Date = new Date()): "ACTIVE" | "EXPIRED" | "REVOKED" {
  if (cert.status === "REVOKED") return "REVOKED";
  return cert.expiresAt <= now ? "EXPIRED" : "ACTIVE";
}

export async function issueDeviceCertificate(
  admin: { id: number },
  deviceId: number,
  csrPem: string,
  options: { ip?: string | null } = {},
) {
  const device = await prisma.registeredDevice.findUnique({
    where: { id: deviceId },
    select: { id: true, label: true, deviceIdentifier: true, status: true },
  });
  if (!device) throw new AppError(404, "NOT_FOUND", "Device not found.");
  if (device.status !== "ACTIVE") {
    throw new AppError(409, "DEVICE_INACTIVE", "Activate the device before issuing a certificate for it.");
  }

  let request: x509.Pkcs10CertificateRequest;
  try {
    request = new x509.Pkcs10CertificateRequest(csrPem);
  } catch {
    throw new AppError(400, "INVALID_CSR", "The signing request could not be read. Paste the complete request.");
  }
  if (!(await request.verify())) {
    throw new AppError(400, "INVALID_CSR", "The signing request's signature is invalid.");
  }

  const commonNames = request.subjectName.getField("CN");
  if (commonNames.length !== 1 || commonNames[0] !== device.deviceIdentifier) {
    throw new AppError(400, "CSR_NAME_MISMATCH", "The request's name (CN) must match this device's registered identifier.");
  }

  const keyAlgorithm = request.publicKey.algorithm as EcKeyAlgorithm;
  if (keyAlgorithm.name !== "ECDSA" || keyAlgorithm.namedCurve !== "P-256") {
    throw new AppError(400, "INVALID_CSR", "The device key must be an ECDSA P-256 key.");
  }
  const publicKey = await request.publicKey.export({ name: "ECDSA", namedCurve: "P-256" }, ["verify"]);

  const ca = await loadDeviceCa(caDirectory(), process.env.DEVICE_CA_PASSPHRASE);
  const now = new Date();
  const serialNumber = randomBytes(16).toString("hex");
  const certificate = await signDeviceCertificate({
    ca,
    publicKey,
    commonName: device.deviceIdentifier,
    serialNumber,
    now,
  });
  const expiresAt = new Date(now.getTime() + DEVICE_CERT_LIFETIME_DAYS * 24 * 3600 * 1000);

  const previous = await prisma.deviceCertificate.findMany({
    where: { deviceId, status: "ACTIVE" },
    select: { id: true },
  });

  const [, created] = await prisma.$transaction([
    prisma.deviceCertificate.updateMany({
      where: { deviceId, status: "ACTIVE" },
      data: { status: "REVOKED", revokedAt: now, revocationReason: "Replaced by a newer certificate" },
    }),
    prisma.deviceCertificate.create({
      data: {
        deviceId,
        serialNumber,
        subject: `CN=${device.deviceIdentifier}, O=Pollify Device`,
        issuedAt: now,
        expiresAt,
        status: "ACTIVE",
        issuedBy: admin.id,
      },
      select: { id: true },
    }),
  ]);

  for (const old of previous) {
    await recordAudit({
      actorId: admin.id,
      actorRole: "SYSTEM_ADMIN",
      action: "CERTIFICATE_REVOKED",
      resourceType: "DeviceCertificate",
      resourceId: String(old.id),
      description: "Previous device certificate revoked because a newer one was issued.",
      ipAddress: options.ip ?? null,
      metadata: { reason: "replaced", deviceId: device.id },
    });
  }
  await recordAudit({
    actorId: admin.id,
    actorRole: "SYSTEM_ADMIN",
    action: "CERTIFICATE_ISSUED",
    resourceType: "DeviceCertificate",
    resourceId: String(created.id),
    description: "Device certificate issued.",
    ipAddress: options.ip ?? null,
    metadata: { deviceId: device.id, validDays: DEVICE_CERT_LIFETIME_DAYS },
  });

  return {
    id: created.id,
    serialNumber,
    expiresAt,
    certificatePem: certificate.toString("pem"),
  };
}

const certificateSelect = {
  id: true,
  serialNumber: true,
  subject: true,
  issuedAt: true,
  expiresAt: true,
  status: true,
  revokedAt: true,
  revocationReason: true,
  device: { select: { id: true, label: true } },
} as const;

export async function listCertificates(query: CertificateListQuery, now: Date = new Date()) {
  const where = {
    ...(query.status === "revoked" ? { status: "REVOKED" } : {}),
    ...(query.status === "active" ? { status: "ACTIVE", expiresAt: { gt: now } } : {}),
    ...(query.status === "expired" ? { status: "ACTIVE", expiresAt: { lte: now } } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.deviceCertificate.count({ where }),
    prisma.deviceCertificate.findMany({
      where,
      orderBy: { issuedAt: "desc" },
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: certificateSelect,
    }),
  ]);
  return {
    items: rows.map((row) => ({ ...row, effective: effectiveStatus(row, now) })),
    total,
    page: query.page,
    pageSize: PAGE_SIZE,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

export async function listDeviceCertificates(deviceId: number, now: Date = new Date()) {
  const rows = await prisma.deviceCertificate.findMany({
    where: { deviceId },
    orderBy: { issuedAt: "desc" },
    take: 20,
    select: certificateSelect,
  });
  return rows.map((row) => ({ ...row, effective: effectiveStatus(row, now) }));
}

export async function revokeCertificate(
  admin: { id: number },
  id: number,
  reason: string,
  options: { ip?: string | null } = {},
) {
  const cert = await prisma.deviceCertificate.findUnique({ where: { id }, select: { id: true, status: true, deviceId: true } });
  if (!cert) throw new AppError(404, "NOT_FOUND", "Certificate not found.");
  if (cert.status === "REVOKED") throw new AppError(409, "NO_CHANGE", "This certificate is already revoked.");

  const now = new Date();
  await prisma.deviceCertificate.update({
    where: { id },
    data: { status: "REVOKED", revokedAt: now, revocationReason: reason },
  });
  await recordAudit({
    actorId: admin.id,
    actorRole: "SYSTEM_ADMIN",
    action: "CERTIFICATE_REVOKED",
    resourceType: "DeviceCertificate",
    resourceId: String(id),
    description: "Device certificate revoked.",
    ipAddress: options.ip ?? null,
    metadata: { reason, deviceId: cert.deviceId },
  });
  return { id, status: "REVOKED" as const };
}
