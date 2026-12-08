import { ScheduleCalendar } from "@/components/activities/schedule-calendar";
import { schoolDateKey, schoolSessionWindow } from "@/lib/schedule-dates";
import { requireInstructor } from "@/lib/session";
import { getSchedule } from "@/services/schedule.service";

export const metadata = { title: "Schedule" };

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const instructor = await requireInstructor();
  const now = new Date();
  const today = schoolDateKey(now);
  const { month } = await searchParams;
  const currentMonth = typeof month === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(month)
    ? month : today.slice(0, 7);
  const [year, monthNumber] = currentMonth.split("-").map(Number);
  const previous = new Date(Date.UTC(year, monthNumber - 2, 1)).toISOString().slice(0, 7);
  const next = new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 7);
  const start = schoolSessionWindow(`${currentMonth}-01`, 0, 1).opensAt;
  const end = schoolSessionWindow(`${next}-01`, 0, 1).opensAt;
  const schedule = await getSchedule(instructor.id, start, end, now);

  return (
    <ScheduleCalendar {...schedule} month={currentMonth} today={today} previous={previous} next={next} serverNow={now.getTime()} />
  );
}
