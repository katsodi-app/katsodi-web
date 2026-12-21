import { liveRooms } from "@/lib/server/live-rooms";
import { roomCovers } from "@/lib/server/room-covers";
import { createRoom } from "@/lib/server/room-operations";
import {
  actionErrorCode,
  formFrom,
  nativeError,
  nativeOk,
  nativeRoute,
  readJsonObject,
} from "@/lib/server/native-api";
export const runtime = "nodejs";

/**
 * Open shared rooms, newest first (at most 50), as the website's catalogue
 * shows them: guests see public rooms only; RLS decides what a signed-in
 * account may read. `live` counts the people in each open public room now
 * (room id -> count; empty when the count is unavailable). `covers`: the
 * cover of what each music room plays now (room id -> link; only those known
 * within a moment).
 */
export async function GET(request: Request) {
  return nativeRoute(request, "optional", async (requestId) => {
    const result = await liveRooms(50);
    if (result.status === "unconfigured")
      return nativeError("not_configured", requestId);
    if (result.status === "error") return nativeError("unavailable", requestId);
    const { rooms, signedIn, live } = result;
    const covers = await roomCovers(rooms);
    return nativeOk({ rooms, signedIn, live, covers }, requestId);
  });
}

const CREATE_FIELDS = [
  "name",
  "description",
  "format",
  "visibility",
  "url",
  "art",
  "fandomId",
  "import",
  "musicMode",
];

/**
 * Creates a shared room. Body: { name, description, format, visibility,
 * url, art, fandomId?, import?, musicMode? } with the same limits as the
 * website; musicMode ("synced" | "own") for music rooms, synced when absent.
 * Not idempotent: the client must not resend after an ambiguous failure.
 */
export async function POST(request: Request) {
  return nativeRoute(request, "required", async (requestId) => {
    const body = await readJsonObject(request);
    if (Object.keys(body).some((key) => !CREATE_FIELDS.includes(key)))
      return nativeError("invalid_request", requestId);
    const result = await createRoom(formFrom(body));
    if (result.status === "created")
      return nativeOk(
        { id: result.id, importFailed: result.importFailed },
        requestId,
        201,
      );
    return nativeError(actionErrorCode(result), requestId);
  });
}
