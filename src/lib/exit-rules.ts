// Automatic exit submissions use the attempt's answers. Passive browser events
// can fire together, so only explicit navigation can repeat a pending warning.
export type ExitEvent = "left" | "navigate" | "stay" | "leave";
export type ExitOutcome = "pending" | "stayed" | "saved" | "ignored";

export type ExitChange = {
  warnedNow?: boolean;
  decision?: "STAY";
  submit?: boolean;
};

export function decideExit(
  stage: number,
  decision: string | null,
  event: ExitEvent,
): { outcome: ExitOutcome; change: ExitChange } {
  if (stage === 2) return { outcome: "ignored", change: {} };

  if (stage === 0) {
    if (event === "left" || event === "navigate") {
      return { outcome: "pending", change: { warnedNow: true } };
    }
    return { outcome: "ignored", change: {} };
  }

  if (event === "stay") {
    if (decision === null) return { outcome: "stayed", change: { decision: "STAY" } };
    return { outcome: "ignored", change: {} };
  }
  if (event === "left" && decision === null) return { outcome: "pending", change: {} };
  return { outcome: "saved", change: { submit: true } };
}
