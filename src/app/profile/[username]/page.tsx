import type { Metadata } from "next";
import { ProfilePage, type PublicProfile } from "@/components/community-pages";
import { currentAccount } from "@/lib/supabase/server";
import { profileMediaState } from "@/lib/server/profile-media-state";
import { claimDailyXp } from "@/lib/server/progression";
import {
  loadFriendTime,
  loadFriendsWithTime,
  loadProfile,
  usernamePattern,
} from "@/lib/server/public-profile";
import { pageMetadata } from "@/lib/site";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  // Profiles are visible to signed-in people only: never indexed.
  return pageMetadata({
    path: `/profile/${encodeURIComponent((await params).username)}`,
    title: "Профиль · Katsodi",
    index: false,
  });
}
export default async function Page({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  if (!usernamePattern.test(username)) return <ProfilePage profile={null} />;
  const { client, user } = await currentAccount();
  if (!client || !user) return <ProfilePage profile={null} />;
  await claimDailyXp(client);
  let profile: PublicProfile | null = null;
  try {
    const core = await loadProfile(client, username);
    if (core) {
      const { id, ...shown } = core;
      const self = id === user.id;
      // Your own page lists friends with time together; someone else's shows
      // only the time you two spent together.
      const [media, friends, time, blocks] = await Promise.all([
        profileMediaState(client, id),
        self ? loadFriendsWithTime(client) : Promise.resolve(null),
        self ? Promise.resolve(null) : loadFriendTime(client),
        // Answers only when migration 3800 (reports) is applied.
        self ? Promise.resolve(null) : client.rpc("my_blocked_ids"),
      ]);
      profile = {
        ...shown,
        media,
        self,
        reportId: blocks && !blocks.error ? id : undefined,
        friends,
        togetherSeconds: time ? (time[id] ?? null) : null,
      };
    }
  } catch {
    profile = null;
  }
  return <ProfilePage profile={profile} />;
}
