// Device registry for ADMINISTRATORS (Phase 7). Records which student and
// instructor devices are registered. Certificates are issued in Phase 8.
//
// Privacy: a student device is identified only by the school student number that
// the administrator verified in person. No student account is created, and no
// student names are stored here.
import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import type { DeviceListQuery, RegisterDeviceInput } from "../lib/validation";
import { recordAudit } from "./audit-log.service";

const PAGE_SIZE = 20;

const listSelect = {
  id: true,
  label: true,
  ownerType: true,
  studentReference: true,
  status: true,
  verifiedAt: true,
  createdAt: true,
  instructor: { select: { id: true, fullName: true } },
} as const;

export async function listDevices(query: DeviceListQuery) {
  const where = {
    ...(query.q
      ? { OR: [{ label: { contains: query.q } }, { studentReference: { contains: query.q } }] }
      : {}),
    ...(query.owner !== "all" ? { ownerType: query.owner } : {}),
    ...(query.status === "active" ? { status: "ACTIVE" } : {}),
    ...(query.status === "inactive" ? { status: "INACTIVE" } : {}),
  };
  const [total, items] = await Promise.all([
    prisma.registeredDevice.count({ where }),
    prisma.registeredDevice.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: listSelect,
    }),
  ]);
  return {
    items,
    total,
    page: query.page,
    pageSize: PAGE_SIZE,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

export async function getDeviceDetail(id: number) {
  const device = await prisma.registeredDevice.findUnique({
    where: { id },
    select: {
      ...listSelect,
      deviceIdentifier: true,
      updatedAt: true,
      verifiedBy: true,
      registeredBy: true,
    },
  });
  if (!device) return null;

  const history = await prisma.auditLog.findMany({
    where: { resourceType: "RegisteredDevice", resourceId: String(id) },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, action: true, description: true, actorId: true, actorRole: true, metadata: true, createdAt: true },
  });
  return { device, history };
}

/** Owners may have only one ACTIVE device at a time. */
async function ensureNoOtherActiveDevice(
  owner: { ownerType: string; studentReference?: string | null; instructorId?: number | null },
  exceptId?: number,
): Promise<void> {
  const clash = await prisma.registeredDevice.findFirst({
    where: {
      status: "ACTIVE",
      ownerType: owner.ownerType,
      ...(owner.ownerType === "STUDENT"
        ? { studentReference: owner.studentReference ?? "" }
        : { instructorId: owner.instructorId ?? 0 }),
      ...(exceptId ? { NOT: { id: exceptId } } : {}),
    },
    select: { id: true },
  });
  if (clash) {
    const message =
      owner.ownerType === "STUDENT"
        ? "This student number already has an active device. Deactivate that device first."
        : "This instructor already has an active device. Deactivate that device first.";
    throw new AppError(409, "DUPLICATE_OWNER", message);
  }
}

export async function registerDevice(
  admin: { id: number },
  input: RegisterDeviceInput,
  options: { ip?: string | null } = {},
) {
  if (input.ownerType === "STUDENT") {
    const studentReference = input.studentReference.toUpperCase();
    await ensureNoOtherActiveDevice({ ownerType: "STUDENT", studentReference });
    const device = await createDevice(admin, { ...input, studentReference }, options);
    return device;
  }

  const instructor = await prisma.instructor.findUnique({ where: { id: input.instructorId }, select: { id: true } });
  if (!instructor) throw new AppError(404, "NOT_FOUND", "Instructor not found.");
  await ensureNoOtherActiveDevice({ ownerType: "INSTRUCTOR", instructorId: instructor.id });
  return createDevice(admin, input, options);
}

async function createDevice(
  admin: { id: number },
  input: RegisterDeviceInput & { studentReference?: string },
  options: { ip?: string | null },
) {
  const now = new Date();
  const device = await prisma.registeredDevice.create({
    data: {
      deviceIdentifier: randomUUID(),
      label: input.label,
      ownerType: input.ownerType,
      instructorId: input.ownerType === "INSTRUCTOR" ? input.instructorId : null,
      studentReference: input.ownerType === "STUDENT" ? input.studentReference ?? null : null,
      status: "ACTIVE",
      verifiedAt: now,
      verifiedBy: admin.id,
      registeredBy: admin.id,
    },
    select: { id: true, label: true, ownerType: true, status: true },
  });

  await recordAudit({
    actorId: admin.id,
    actorRole: "SYSTEM_ADMIN",
    action: "DEVICE_REGISTERED",
    resourceType: "RegisteredDevice",
    resourceId: String(device.id),
    description: `${device.ownerType === "STUDENT" ? "Student" : "Instructor"} device registered after an in-person identity check.`,
    ipAddress: options.ip ?? null,
    metadata: { ownerType: device.ownerType },
  });
  return device;
}

export async function setDeviceActive(
  admin: { id: number },
  id: number,
  active: boolean,
  options: { reason?: string; ip?: string | null } = {},
) {
  const current = await prisma.registeredDevice.findUnique({
    where: { id },
    select: { id: true, status: true, ownerType: true, studentReference: true, instructorId: true },
  });
  if (!current) throw new AppError(404, "NOT_FOUND", "Device not found.");
  if ((current.status === "ACTIVE") === active) {
    throw new AppError(409, "NO_CHANGE", active ? "This device is already active." : "This device is already inactive.");
  }
  if (active) {
    await ensureNoOtherActiveDevice(current, id);
  }

  const updated = await prisma.registeredDevice.update({
    where: { id },
    data: { status: active ? "ACTIVE" : "INACTIVE" },
    select: { id: true, label: true, status: true },
  });

  await recordAudit({
    actorId: admin.id,
    actorRole: "SYSTEM_ADMIN",
    action: active ? "DEVICE_ACTIVATED" : "DEVICE_DEACTIVATED",
    resourceType: "RegisteredDevice",
    resourceId: String(id),
    description: active ? "Device activated." : "Device deactivated.",
    ipAddress: options.ip ?? null,
    metadata: active ? undefined : { reason: options.reason ?? "" },
  });
  return updated;
}
