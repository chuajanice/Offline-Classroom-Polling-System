// One-time enrollment codes (Phase 8b). Pure helpers, no database access.
import { createHash, randomInt } from "node:crypto";

// No look-alike characters (0/O, 1/I/L).
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ENROLLMENT_CODE_LENGTH = 10;
export const ENROLLMENT_CODE_LIFETIME_MINUTES = 15;

/** Random 10-character code, shown as XXXXX-XXXXX. About 50 bits of entropy. */
export function generateEnrollmentCode(): string {
  let raw = "";
  for (let i = 0; i < ENROLLMENT_CODE_LENGTH; i++) raw += ALPHABET[randomInt(ALPHABET.length)];
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

/** Users may type lower case, spaces or dashes. Everything is normalised before hashing. */
export function normalizeEnrollmentCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, "");
}

export function hashEnrollmentCode(input: string): string {
  return createHash("sha256").update(normalizeEnrollmentCode(input)).digest("hex");
}

/** True when the typed code has the right shape. Rejects anything else before touching the database. */
export function isWellFormedEnrollmentCode(input: string): boolean {
  const normalized = normalizeEnrollmentCode(input);
  return normalized.length === ENROLLMENT_CODE_LENGTH && [...normalized].every((c) => ALPHABET.includes(c));
}
