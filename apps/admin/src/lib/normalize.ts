/** Stored and compared in one form only: trimmed and lower-case. */
export function normalizeAdminEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Trims and collapses internal whitespace in a full name. */
export function normalizeFullName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}
