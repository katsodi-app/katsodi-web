import { currentAccount } from "@/lib/supabase/server";
import { networkRoomRecord } from "@/lib/server/network-data";
import {
  nativeError,
  nativeOk,
  nativeRoute,
  readJsonObject,
} from "@/lib/server/native-api";
import { recommendationInputs } from "@/lib/server/recommendations";
import { mergeTaste, recommendRooms } from "@/lib/recommend";
import { parseTaste, tasteSignals, type TasteRecord } from "@/lib/taste";
import { fandoms } from "@/lib/fandoms";
export const runtime = "nodejs";

/**
 * "For you" for the apps: the same ranking as the website's catalogue
 * (src/lib/recommend.ts). GET takes `locale` (ru | en) and `limit` (1..24)
 * in the query. POST takes { locale, limit, taste } as JSON, where `taste`
 * is the device's visit record in the katsodi_taste shape
 * (src/lib/taste.ts), sent only when the person allowed personalization in
 * the app; it is used for this answer only and never stored. Signed-in
 * callers also get their account history (migration 2900; without it the
 * list falls back to live, new and language signals).
 */
export async function GET(request: Request) {
  return nativeRoute(request, "optional", async (requestId) => {
    const url = new URL(request.url);
    return answer(
      requestId,
      url.searchParams.get("locale"),
      url.searchParams.get("limit"),
      null,
    );
  });
}

export async function POST(request: Request) {
  return nativeRoute(request, "optional", async (requestId) => {
    const body = await readJsonObject(request);
    if (
      Object.keys(body).some(
        (key) => !["locale", "limit", "taste"].includes(key),
      )
    )
      return nativeError("invalid_request", requestId);
    const taste =
      body.taste && typeof body.taste === "object"
        ? parseTaste(JSON.stringify(body.taste))
        : null;
    return answer(requestId, body.locale, body.limit, taste);
  });
}

async function answer(
  requestId: string,
  localeValue: unknown,
  limitValue: unknown,
  device: TasteRecord | null,
) {
  // Rooms are matched by script: Polish (Latin) ranks like English.
  const locale = localeValue === "en" || localeValue === "pl" ? "en" : "ru";
  const limit = Math.min(24, Math.max(1, Number(limitValue) || 12));
  const { client, user } = await currentAccount();
  if (!client) return nativeError("not_configured", requestId);
  const [{ data, error }, inputs] = await Promise.all([
    client
      .from("rooms")
      .select("*")
      .is("closed_at", null)
      .eq("visibility", "public")
      .order("created_at", { ascending: false })
      .limit(50),
    recommendationInputs(client, !!user),
  ]);
  const parsed = networkRoomRecord.array().safeParse(data);
  if (error || !parsed.success) return nativeError("unavailable", requestId);
  const items = recommendRooms(parsed.data, {
    taste: mergeTaste(inputs.account, tasteSignals(device)),
    live: inputs.live,
    locale,
    userId: user?.id ?? null,
    limit,
    fandomName: (id) => fandoms.find((f) => f.id === id)?.name,
  });
  return nativeOk(
    {
      items: items.map(({ room, reason }) => ({
        room,
        reason,
        people: inputs.live[room.id] ?? 0,
      })),
      personalized: !!inputs.account || !!device,
    },
    requestId,
  );
}
