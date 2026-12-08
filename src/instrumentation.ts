export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.POLLIFY_SESSION_SCHEDULER !== "1") return;

  const { syncScheduledSessions } = await import("./services/schedule.service");
  const runtime = globalThis as typeof globalThis & { pollifyScheduler?: ReturnType<typeof setTimeout> };
  if (runtime.pollifyScheduler) return;

  async function tick() {
    try {
      await syncScheduledSessions();
    } catch (error) {
      console.error("Could not update scheduled Pollify sessions.", error);
    } finally {
      runtime.pollifyScheduler = setTimeout(tick, 5000).unref();
    }
  }
  runtime.pollifyScheduler = setTimeout(tick, 0).unref();
}
