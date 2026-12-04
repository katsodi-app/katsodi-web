import { RoomList } from "@/components/room-list";
import { liveRooms } from "@/lib/server/live-rooms";

export default function Page() {
  // Not awaited: Home renders at once and the shared rooms stream into
  // their shelf (a Suspense boundary in RoomList) when the query returns.
  return <RoomList home live={liveRooms()} />;
}
