// Server-side input validation with Zod. Never trust the browser.
import { z } from "zod";
import { AppError } from "./errors";

export const adminLoginSchema = z.object({
  email: z.string().trim().min(1, "Enter your email address.").max(150).email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password.").max(1024),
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
