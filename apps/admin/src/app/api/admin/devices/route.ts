// GET /api/admin/devices: list registered devices (filters, pagination).
// POST /api/admin/devices: register a device after an in-person identity check.
import { assertSameOrigin, errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { requireAdminApi } from "@/lib/admin-session";
import { clientIp } from "@/lib/request-info";
import { deviceListQuerySchema, parseOrThrow, registerDeviceSchema } from "@/lib/validation";
import { listDevices, registerDevice } from "@/services/device-management.service";

export async function GET(request: Request) {
  try {
    await requireAdminApi();
    const query = parseOrThrow(deviceListQuerySchema, Object.fromEntries(new URL(request.url).searchParams));
    return jsonOk(await listDevices(query));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireAdminApi();
    const input = parseOrThrow(registerDeviceSchema, await readJsonBody(request));
    const device = await registerDevice(admin, input, { ip: clientIp(request) });
    return jsonOk({ device }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
