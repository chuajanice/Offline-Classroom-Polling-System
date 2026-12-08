import { z } from "zod";

const positiveId = z.number().int().positive().max(2147483647);
const count = z.number().int().nonnegative().max(2147483647);
const uuid = z.uuid();
const databaseBoolean = z.union([z.literal(0), z.literal(1), z.boolean()]).transform(Boolean);
const passwordHash = z.string().regex(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);

const changeBase = z.object({
  id: uuid,
  instructorId: positiveId,
  instructorEmail: z.email().max(150),
});

const change = z.discriminatedUnion("operation", [
  changeBase.extend({ operation: z.literal("ACTIVATE") }),
  changeBase.extend({ operation: z.literal("DEACTIVATE"), reason: z.string().trim().min(5).max(255) }),
  changeBase.extend({ operation: z.literal("RESET_PASSWORD"), passwordHash }),
  changeBase.extend({ operation: z.literal("DELETE") }),
]);

export const instructorChangeBundleSchema = z.object({
  version: z.literal(1),
  sourceId: uuid,
  changes: z.array(change).min(1),
});

export type InstructorChangeBundle = z.infer<typeof instructorChangeBundleSchema>;

const snapshotHeaderSchema = z.object({ type: z.literal("source"), version: z.literal(1), sourceId: uuid });
const snapshotRowSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("instructor"),
    id: positiveId,
    fullName: z.string().min(1).max(120),
    email: z.email().max(150),
    isActive: databaseBoolean,
    mustChangePassword: databaseBoolean,
    createdAt: z.iso.datetime().transform((value) => new Date(value)),
    lastLoginAt: z.iso.datetime().nullable().transform((value) => value ? new Date(value) : null),
    classroomCount: count,
    activeSessions: count,
    hasHistory: databaseBoolean,
  }),
  z.object({
    type: z.literal("receipt"),
    id: uuid,
    result: z.enum(["APPLIED", "REJECTED"]),
    message: z.string().max(255).nullable(),
  }),
  z.object({ type: z.literal("end") }),
]);

export function parseInstructorSnapshot(document: string) {
  const [header, ...lines] = document.trim().split(/\r?\n/);
  const { sourceId } = snapshotHeaderSchema.parse(JSON.parse(header));
  const rows = lines.map((line) => snapshotRowSchema.parse(JSON.parse(line)));
  if (rows.pop()?.type !== "end" || rows.some((row) => row.type === "end")) {
    throw new Error("The Docker instructor export is incomplete.");
  }
  const instructors = rows.flatMap((row) => {
    if (row.type !== "instructor") return [];
    const { type: _type, ...instructor } = row;
    return [{ ...instructor, sourceId }];
  });
  const receipts = rows.flatMap((row) => row.type === "receipt" ? [row] : []);
  return { sourceId, instructors, receipts };
}
