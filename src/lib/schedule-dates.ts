export const SCHOOL_TIME_ZONE = "Asia/Manila";
const schoolDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: SCHOOL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});
const schoolTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: SCHOOL_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function schoolDateKey(date: Date) {
  return schoolDate.format(date);
}

export function timeToMinute(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function schoolMinute(date: Date) {
  return timeToMinute(schoolTime.format(date));
}

export function timeInputValue(minute: number | null) {
  if (minute === null) return "";
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

export function formatSessionHours(start: number, end: number) {
  return `${timeInputValue(start)}–${timeInputValue(end)}${end < start ? " (+1 day)" : ""}`;
}

export function schoolSessionWindow(date: string, start: number, end: number) {
  const midnight = Date.parse(`${date}T00:00:00+08:00`);
  return {
    opensAt: new Date(midnight + start * 60_000),
    closesAt: new Date(midnight + (end + (end < start ? 1440 : 0)) * 60_000),
  };
}

export function activityHours(activity: {
  sessionStartMinute: number | null;
  sessionEndMinute: number | null;
  opensAt: Date | null;
  closesAt: Date | null;
}) {
  const start = activity.sessionStartMinute ?? (activity.opensAt ? schoolMinute(activity.opensAt) : null);
  const end = activity.sessionEndMinute ?? (activity.closesAt ? schoolMinute(activity.closesAt) : null);
  return start !== null && end !== null && start !== end ? { start, end } : null;
}
