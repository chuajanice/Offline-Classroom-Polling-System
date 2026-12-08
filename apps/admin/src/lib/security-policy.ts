// The security rules in force, shown READ-ONLY on the Settings page.
// These are fixed in code on purpose: an administrator cannot weaken them from the web interface.
import { ADMIN_IDLE_TIMEOUT_MS, ADMIN_SESSION_TTL_MS } from "./security";

export const SECURITY_POLICY = {
  sessionLifetimeHours: ADMIN_SESSION_TTL_MS / (60 * 60 * 1000),
  idleTimeoutMinutes: ADMIN_IDLE_TIMEOUT_MS / (60 * 1000),
  // Matches the limiters in lib/rate-limit.ts (5 per e-mail, 20 per address, 15-minute window).
  failedLoginsPerEmail: 5,
  failedLoginsPerAddress: 20,
  loginWindowMinutes: 15,
  minimumAdminPasswordLength: 12,
} as const;
