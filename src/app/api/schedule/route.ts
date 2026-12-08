import { assertSameOrigin, errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { parseDottedOrThrow, scheduleSessionInputSchema } from "@/lib/builder-validation";
import { requireInstructorApi } from "@/lib/session";
import { scheduleSession } from "@/services/schedule.service";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const instructor = await requireInstructorApi();
    const input = parseDottedOrThrow(scheduleSessionInputSchema, await readJsonBody(request));
    const session = await scheduleSession(instructor.id, input.activityId, input.date, new Date(), input.sectionLabel);
    return jsonOk({ session }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
