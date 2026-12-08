// Server-side input validation with Zod. Never trust the browser.
import { z } from "zod";
import { AppError } from "./errors";

export const adminLoginSchema = z.object({
  email: z.string().trim().min(1, "Enter your email address.").max(150).email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password.").max(1024),
});

export const adminRegisterSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Enter your full name.")
      .max(120, "Keep your name under 120 characters.")
      .transform((value) => value.replace(/\s+/g, " ")),
    email: z
      .string()
      .trim()
      .min(1, "Enter your email address.")
      .max(150)
      .email("Enter a valid email address.")
      .transform((value) => value.toLowerCase()),
    password: z.string().min(12, "Use at least 12 characters.").max(128, "Use at most 128 characters."),
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

/** Parses input and throws a 400 AppError with per-field messages on failure. */
export function parseOrThrow<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!fields[key]) fields[key] = issue.message;
  }
  throw new AppError(400, "VALIDATION_FAILED", "Please check the highlighted fields.", { fields });
}

export const instructorListQuerySchema = z.object({
  q: z.string().trim().max(100).default(""),
  status: z.enum(["all", "active", "inactive"]).default("all"),
  sort: z.enum(["registered", "lastLogin", "name"]).default("registered"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
export type InstructorListQuery = z.infer<typeof instructorListQuerySchema>;

export const deactivateSchema = z.object({
  reason: z.string().trim().min(5, "Give a reason of at least 5 characters.").max(255, "Keep the reason under 255 characters."),
});

/** Route parameter ids: positive whole numbers only. Anything else is a 400. */
export function parseIdParam(value: string): number {
  const id = Number(value);
  if (!/^\d{1,9}$/.test(value) || !Number.isSafeInteger(id) || id < 1) {
    throw new AppError(400, "INVALID_ID", "Invalid instructor id.");
  }
  return id;
}

const dateText = z
  .string()
  .max(10)
  .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Use a date like 2026-11-27.")
  .default("");

export const auditLogQuerySchema = z
  .object({
    action: z.string().trim().max(60).regex(/^[A-Z0-9_]*$/, "Invalid event name.").default(""),
    from: dateText,
    to: dateText,
    page: z.coerce.number().int().min(1).max(100000).default(1),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: "The end date must be on or after the start date.",
    path: ["to"],
  });
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;

export const profileNameSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name.").max(120, "Keep your name under 120 characters."),
});

export const adminPasswordChangeSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(1024),
  newPassword: z.string().min(12, "Use at least 12 characters.").max(128, "Use at most 128 characters."),
});
