import { assertSameOrigin, errorResponse, jsonOk } from "@/lib/api";
import { parseIdParam } from "@/lib/builder-validation";
import { requireInstructorApi } from "@/lib/session";
import { cancelScheduledSession } from "@/services/schedule.service";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const instructor = await requireInstructorApi();
    await cancelScheduledSession(instructor.id, parseIdParam((await params).id));
    return jsonOk({ cancelled: true });
  } catch (error) {
    return errorResponse(error);
  }
}
