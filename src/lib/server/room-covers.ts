import { mediaDetails } from "./media-details";

/**
 * The cover of what each music room plays now (room id -> https link), for
 * the room cards. Only links already in the rooms are looked up (cached 10
 * minutes by mediaDetails); what is not known within [budgetMs] is left out
 * so the list never waits on a slow provider.
 */
export async function roomCovers(
  rooms: { id: string; format: string; url: string }[],
  budgetMs = 2500,
): Promise<Record<string, string>> {
  const wanted = rooms.filter((r) => r.format === "music" && /^https:\/\//.test(r.url)).slice(0, 50);
  const covers: Record<string, string> = {};
  let next = 0;
  const work = Promise.all(
    Array.from({ length: Math.min(8, wanted.length) }, async () => {
      while (next < wanted.length) {
        const room = wanted[next++];
        const details = await mediaDetails(room.url).catch(() => null);
        if (details?.thumbnail?.startsWith("https://")) covers[room.id] = details.thumbnail;
      }
    }),
  );
  await Promise.race([work, new Promise((resolve) => setTimeout(resolve, budgetMs))]);
  return { ...covers };
}
