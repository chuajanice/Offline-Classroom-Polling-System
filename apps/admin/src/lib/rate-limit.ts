// Failed-attempt throttle for ADMINISTRATOR login. Same algorithm as the
// classroom app's limiter, with a stricter default: 5 failures per 15 minutes
// per e-mail address. State lives in this Node process (single-server LAN deployment).

export class FailedAttemptLimiter {
  private readonly failures = new Map<string, number[]>();
  private readonly maxFailures: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(maxFailures = 5, windowMs = 15 * 60 * 1000, now: () => number = Date.now) {
    this.maxFailures = maxFailures;
    this.windowMs = windowMs;
    this.now = now;
  }

  /** Is another attempt allowed right now? If not, how long until it is? */
  check(key: string): { allowed: boolean; retryAfterSeconds: number } {
    const recent = this.recent(key);
    if (recent.length < this.maxFailures) return { allowed: true, retryAfterSeconds: 0 };
    const unblockAt = recent[0] + this.windowMs;
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((unblockAt - this.now()) / 1000)) };
  }

  recordFailure(key: string): void {
    const recent = this.recent(key);
    recent.push(this.now());
    this.failures.set(key, recent);
    if (this.failures.size > 5000) this.prune();
  }

  reset(key: string): void {
    this.failures.delete(key);
  }

  private recent(key: string): number[] {
    const cutoff = this.now() - this.windowMs;
    const recent = (this.failures.get(key) ?? []).filter((t) => t > cutoff);
    if (recent.length === 0) this.failures.delete(key);
    return recent;
  }

  private prune(): void {
    for (const key of [...this.failures.keys()]) this.recent(key);
  }
}

// One shared instance per server process, kept on globalThis so hot reloads keep the counters.
const globalForAdminLimiter = globalThis as unknown as { adminLoginLimiter?: FailedAttemptLimiter };
export const adminLoginLimiter: FailedAttemptLimiter =
  globalForAdminLimiter.adminLoginLimiter ?? (globalForAdminLimiter.adminLoginLimiter = new FailedAttemptLimiter());

// Per-address limiter: counts failures from one computer across ALL e-mail addresses,
// so guessing many accounts from one machine is also blocked. Higher limit, since
// several administrators may share one office address.
const globalForAdminIpLimiter = globalThis as unknown as { adminIpLimiter?: FailedAttemptLimiter };
export const adminIpLimiter: FailedAttemptLimiter =
  globalForAdminIpLimiter.adminIpLimiter ?? (globalForAdminIpLimiter.adminIpLimiter = new FailedAttemptLimiter(20));
