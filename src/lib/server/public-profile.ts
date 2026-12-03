import "server-only";
import { z } from "zod";
import { categories, type Category } from "@/lib/fandoms";
import type { currentAccount } from "@/lib/supabase/server";
import type { Progress } from "@/lib/progression";
import { profileProgress } from "./progression";

type Client = NonNullable<Awaited<ReturnType<typeof currentAccount>>["client"]>;

export type ProfileCore = {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  created_at?: string;
  fandoms: string[];
  /** Community fandoms (not in the static catalogue) keep their names. */
  communityFandoms: { id: string; name: string; category: Category }[];
  progress: Progress | null;
  /** Whether an avatar / banner exists, and a key that changes with them (no storage paths). */
  hasAvatar?: boolean;
  hasBanner?: boolean;
  mediaVersion?: string | null;
  /** Time in rooms and what it went to (profile_stats, migration 2900); null without it. */
  stats?: ProfileStats | null;
};

const statsRecord = z.object({
  minutes: z.coerce.number(),
  watch_minutes: z.coerce.number(),
  fandoms: z.array(z.object({ id: z.string(), minutes: z.coerce.number() })),
  sites: z.array(z.object({ host: z.string(), minutes: z.coerce.number() })),
});
export type ProfileStats = z.infer<typeof statsRecord>;

const friendTimeRecord = z.array(
  z.object({ user_id: z.string(), seconds: z.coerce.number() }),
);

/** The caller's time with each friend in seconds (my_friend_time); empty without it. */
export async function loadFriendTime(client: Client): Promise<Record<string, number>> {
  try {
    const { data, error } = await client.rpc("my_friend_time");
    const parsed = friendTimeRecord.safeParse(data);
    return !error && parsed.success
      ? Object.fromEntries(parsed.data.map((r) => [r.user_id, r.seconds]))
      : {};
  } catch {
    return {};
  }
}

const friendRecord = z.object({
  friends: z.array(
    z.object({ id: z.string(), username: z.string(), display_name: z.string() }),
  ),
});
export type FriendWithTime = {
  id: string;
  username: string;
  display_name: string;
  /** Seconds spent in the same room; 0 when never or not counted yet. */
  seconds: number;
  avatar: boolean;
  version: string | null;
};

/** The caller's friends, most time together first (empty without the migrations). */
export async function loadFriendsWithTime(client: Client): Promise<FriendWithTime[]> {
  try {
    const [overview, time] = await Promise.all([
      client.rpc("friends_overview"),
      loadFriendTime(client),
    ]);
    const parsed = friendRecord.safeParse(overview.data);
    if (overview.error || !parsed.success) return [];
    // Avatars only where one exists, so the page asks for no missing images.
    const ids = parsed.data.friends.map((f) => f.id);
    const { data: media } = ids.length
      ? await client.from("profiles").select("id,avatar_path,media_updated_at").in("id", ids)
      : { data: [] };
    return parsed.data.friends
      .map((f) => {
        const row = media?.find((m) => m.id === f.id);
        return {
          ...f,
          seconds: time[f.id] ?? 0,
          avatar: typeof row?.avatar_path === "string",
          version: typeof row?.media_updated_at === "string" ? row.media_updated_at : null,
        };
      })
      .sort((a, b) => b.seconds - a.seconds || a.display_name.localeCompare(b.display_name));
  } catch {
    return [];
  }
}

/** Hours, fandoms and sites of a visible profile; null when unavailable. */
export async function loadProfileStats(
  client: Client,
  userId: string,
): Promise<ProfileStats | null> {
  try {
    const { data, error } = await client.rpc("profile_stats", { p_user: userId });
    const parsed = statsRecord.safeParse(data);
    return !error && parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const usernamePattern = /^[a-z][a-z0-9_]{2,23}$/;

/**
 * A profile as the caller may see it (RLS: yourself or someone you share an
 * active room with; otherwise missing and forbidden look the same: null).
 * Shared by the website's profile page and the native API.
 */
export async function loadProfile(
  client: Client,
  username: string,
): Promise<ProfileCore | null> {
  if (!usernamePattern.test(username)) return null;
  const { data, error } = await client
    .from("profiles")
    .select(
      "id,username,display_name,bio,created_at,avatar_path,banner_path,media_updated_at",
    )
    .eq("username", username)
    .maybeSingle();
  if (error || !data) return null;
  const [fandoms, progress, stats] = await Promise.all([
    client
      .from("user_fandoms")
      .select("fandom_id, fandoms(name, category, community)")
      .eq("user_id", data.id),
    profileProgress(client, data.id),
    loadProfileStats(client, data.id),
  ]);
  return {
    id: data.id,
    username: data.username,
    display_name: data.display_name,
    bio: data.bio,
    created_at: data.created_at,
    progress,
    stats,
    hasAvatar: typeof data.avatar_path === "string",
    hasBanner: typeof data.banner_path === "string",
    mediaVersion:
      typeof data.media_updated_at === "string" ? data.media_updated_at : null,
    fandoms: fandoms.error
      ? []
      : (fandoms.data || []).map((row) => String(row.fandom_id)),
    communityFandoms: fandoms.error ? [] : communityNames(fandoms.data || []),
  };
}

function communityNames(
  rows: { fandom_id: unknown; fandoms: unknown }[],
): { id: string; name: string; category: Category }[] {
  return rows.flatMap((row) => {
    const joined = Array.isArray(row.fandoms) ? row.fandoms[0] : row.fandoms;
    const fandom = joined as {
      name?: unknown;
      category?: unknown;
      community?: unknown;
    } | null;
    return fandom?.community === true &&
      typeof fandom.name === "string" &&
      (categories as readonly unknown[]).includes(fandom.category)
      ? [
          {
            id: String(row.fandom_id),
            name: fandom.name,
            category: fandom.category as Category,
          },
        ]
      : [];
  });
}
