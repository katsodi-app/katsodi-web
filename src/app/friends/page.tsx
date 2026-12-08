import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { FriendsPage } from "@/components/community-pages";
import {
  FriendsWorkspace,
  type FriendsOverview,
} from "@/components/friends-workspace";
import { FriendsSignIn } from "@/components/friends-sign-in";
import { currentAccount } from "@/lib/supabase/server";
import { claimDailyXp } from "@/lib/server/progression";
import { loadFriendTime } from "@/lib/server/public-profile";
export const metadata: Metadata = pageMetadata({
  path: "/friends",
  title: "Друзья · Katsodi",
  index: false,
});
export default async function Page() {
  const { client, user } = await currentAccount();
  // No backend: the design-only page explains that the service is coming.
  if (!client) return <FriendsPage />;
  if (!user) return <FriendsSignIn />;
  await claimDailyXp(client);
  const [{ data, error }, time] = await Promise.all([
    client.rpc("friends_overview"),
    loadFriendTime(client),
  ]);
  // Friends migration not applied yet: keep the design-only page.
  if (error || !data || typeof data !== "object") return <FriendsPage />;
  const overview = data as FriendsOverview;
  const ids = [
    ...overview.friends,
    ...overview.incoming,
    ...overview.outgoing,
    ...overview.blocked,
  ].map((p) => ("user_id" in p ? p.user_id : p.id));
  const { data: profiles } = ids.length
    ? await client
        .from("profiles")
        .select("id,avatar_path,media_updated_at")
        .in("id", ids)
    : { data: [] };
  const withAvatar = <T extends { id: string; user_id?: string }>(
    person: T,
  ) => {
    const profile = profiles?.find(
      (p) => p.id === (person.user_id || person.id),
    );
    return {
      ...person,
      avatar: !!profile?.avatar_path,
      version: profile?.media_updated_at,
    };
  };
  return (
    <FriendsWorkspace
      overview={{
        // Most time together first; seconds are 0 before migration 2900.
        friends: overview.friends
          .map((person) => ({ ...withAvatar(person), seconds: time[person.id] ?? 0 }))
          .sort((a, b) => b.seconds - a.seconds),
        incoming: overview.incoming.map(withAvatar),
        outgoing: overview.outgoing.map(withAvatar),
        blocked: overview.blocked.map(withAvatar),
      }}
    />
  );
}
