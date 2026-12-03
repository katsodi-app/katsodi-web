/**
 * Guest bots (supabase/seed/room_bots.sql) visit any fandom room and have
 * one Russian display name in the database. Every client shows them in the
 * reader's language from the `native` strings instead: the key is
 * "botName" + the username in camel case (vechernij_chai → botNameVechernijChai).
 * Fandom bots already exist once per language and keep their own names.
 */
export function botNameKey(username: string): string {
  return (
    "botName" +
    username
      .split("_")
      .filter(Boolean)
      .map((part) => part[0].toUpperCase() + part.slice(1))
      .join("")
  );
}

type Named = { username?: string | null; display_name: string; is_bot?: boolean | null };

/** The bot's name in the reader's language; any other profile as it is. */
export function localBotName<T extends Named>(
  profile: T,
  strings: Record<string, string>,
  isBot = profile.is_bot === true,
): T {
  if (!isBot || !profile.username) return profile;
  const name = strings[botNameKey(profile.username)];
  return name ? { ...profile, display_name: name } : profile;
}
