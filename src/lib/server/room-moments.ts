import "server-only";
import { currentViewer } from "@/lib/supabase/server";
import { roomMomentsSchema, type RoomMoments } from "@/lib/room-moments";

type Client = NonNullable<Awaited<ReturnType<typeof currentViewer>>["client"]>;

/** Undefined before migration 3700 or when it could not be read. */
export async function readMoments(
  client: Client,
  roomId: string,
): Promise<RoomMoments | undefined> {
  const result = await client.rpc("get_room_moments", { p_room: roomId });
  if (result.error) return undefined;
  const parsed = roomMomentsSchema.safeParse(result.data);
  return parsed.success ? parsed.data : undefined;
}

/** For the light refresh a "moment" signal asks for; the database checks access. */
export async function roomMoments(roomId: string) {
  const { client, userId } = await currentViewer();
  if (!client || !userId) return undefined;
  return readMoments(client, roomId);
}
