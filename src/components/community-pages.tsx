"use client";
import { ProfileProgress } from "./profile-progress";
import type { Progress } from "@/lib/progression";
import { ProfileHeader, type ProfileMediaState } from "./profile-media-editor";
import Link from "next/link";
import { useEffect, useState } from "react";
import { recordVisit } from "@/lib/taste";
import { formatDuration } from "@/lib/time-format";
import { UserAvatar } from "./user-avatar";
import type { FriendWithTime, ProfileStats } from "@/lib/server/public-profile";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Clock3,
  Heart,
  Search,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  FileCheck2,
  Flag,
} from "lucide-react";
import { fandoms, type Category } from "@/lib/fandoms";
import { fandomAsset } from "@/data/editorial";
import type { CommunityFandom } from "@/lib/community-fandoms";
import { useWorkspace } from "./workspace-provider";
import { PageIntro, StatePanel } from "./page-design";
import { ReportButton } from "./report-button";
import type { OwnReport } from "@/lib/reports";
import { FandomCard } from "./fandom-card";
import { EditorialImage } from "./editorial-image";
import {
  FandomConnections,
  type FandomRoomsResult,
} from "./fandom-connections";
import { BackendNotice } from "./account-forms";
import { localBotName } from "@/lib/bot-names";
import { EmojiText } from "./emoji";

export function FriendsPage() {
  const { t } = useWorkspace();
  const d = t.design;
  const [tab, setTab] = useState<"connections" | "requests" | "blocked">(
    "connections",
  );
  return (
    <>
      <PageIntro
        eyebrow={d.personalEyebrow}
        title={d.friends}
        description={d.friendsHint}
        motif="people"
      >
        <Link href="/network" className="button button-primary">
          {t.network.catalog}
          <ArrowUpRight size={16} />
        </Link>
      </PageIntro>
      <div className="brand-duo">
        <section className="brand-surface">
          <div
            className="brand-tab-buttons"
            role="group"
            aria-label={d.connections}
          >
            {(["connections", "requests", "blocked"] as const).map((key) => (
              <button
                key={key}
                aria-pressed={tab === key}
                onClick={() => setTab(key)}
              >
                {d[key]}
              </button>
            ))}
          </div>
          <StatePanel
            motif="people"
            title={tab === "connections" ? d.friendsEmpty : d[tab]}
            description={d.friendsEmptyHint}
          />
        </section>
        <aside className="brand-surface">
          <span className="brand-status">
            <Clock3 size={13} />
            {d.planned}
          </span>
          <h2 style={{ marginTop: 24 }}>{d.friends}</h2>
          <label className="search-box planned-search">
            <Search size={17} />
            <span className="sr-only">{d.findPeople}</span>
            <input
              disabled
              placeholder={d.findPeople}
              aria-describedby="friends-service-hint"
            />
          </label>
          <p id="friends-service-hint">{d.friendsPlanned}</p>
          <div className="brand-feature-list">
            <div>
              <Users size={19} />
              <span>
                <h3>{t.network.newRoom}</h3>
                <p>{t.network.inviteHint}</p>
              </span>
            </div>
            <div>
              <Heart size={19} />
              <span>
                <h3>{t.fandoms}</h3>
                <p>{t.fandomIntro}</p>
              </span>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
/** How reports work and what became of the viewer's own. */
export function ModerationPage({
  reports,
  signedIn,
}: {
  /** Undefined before migration 3800. */
  reports?: OwnReport[];
  signedIn: boolean;
}) {
  const { t, locale } = useWorkspace();
  const d = t.design;
  const s = t.safety;
  return (
    <>
      <PageIntro
        eyebrow={d.personalEyebrow}
        title={d.moderation}
        description={s.intro}
        motif="shield"
      />
      <div className="brand-duo">
        {signedIn && reports?.length ? (
          <section className="brand-surface">
            <h2 className="section-index">{s.mine}</h2>
            <ul className="report-list">
              {reports.map((report) => (
                <li key={report.id}>
                  <header>
                    <strong>{s[`about_${report.target_type}`]}</strong>
                    <span className="admin-badge">
                      {s[`status_${report.status}`]}
                    </span>
                    <time dateTime={report.created_at}>
                      {new Date(report.created_at).toLocaleDateString(locale)}
                    </time>
                  </header>
                  <p>
                    {report.name && <>{report.name} · </>}
                    {s[`reason_${report.reason}`]}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <StatePanel
            title={s.mine}
            description={
              !signedIn ? s.mineLogin : reports ? s.mineEmpty : s.mineOff
            }
            motif="shield"
          >
            {signedIn ? (
              <Link href="/home" className="button button-secondary">
                {t.returnHome}
              </Link>
            ) : (
              <Link href="/login" className="button button-primary">
                {t.network.login}
              </Link>
            )}
          </StatePanel>
        )}
        <aside className="brand-surface">
          <p className="section-index">{s.how}</p>
          <div className="brand-feature-list">
            {[
              { title: s.how1, body: s.how1Hint, Icon: Flag },
              { title: s.how2, body: s.how2Hint, Icon: ShieldCheck },
              { title: s.how3, body: s.how3Hint, Icon: FileCheck2 },
            ].map(({ title, body, Icon }) => (
              <div key={title}>
                <Icon size={19} />
                <span>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </span>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </>
  );
}
export function FandomDetail({
  id,
  roomsResult,
  community = null,
}: {
  id: string;
  roomsResult?: FandomRoomsResult;
  /** A fandom approved from a member's request (Task 8). */
  community?: CommunityFandom | null;
}) {
  const { t, state, ready, toggleFandom } = useWorkspace();
  const f = community ?? fandoms.find((item) => item.id === id)!;
  const selected = state.followed.includes(id);
  // A fandom page counts for "For you" (only with personalization consent).
  useEffect(() => recordVisit({ fandomId: id }), [id]);
  return (
    <>
      <Link href="/fandoms" className="text-link room-back-link">
        <ArrowLeft size={16} />
        {t.design.backFandoms}
      </Link>
      <header className="fandom-detail-hero">
        <div className="fandom-detail-poster">
          <EditorialImage
            asset={fandomAsset(f)}
            sizes="(max-width: 760px) 150px, 240px"
            priority
          />
        </div>
        <div>
          <p className="eyebrow">
            {t[f.category]} /{" "}
            {community ? t.fandomRequest.communityBadge : "KATSODI"}
          </p>
          <h1>
            {f.name}
            <span className="brand-period">.</span>
          </h1>
          <p>{t.design.fandomDetailHint}</p>
          <button
            disabled={!ready}
            className={`button ${selected ? "button-secondary" : "button-primary"}`}
            aria-pressed={selected}
            onClick={() => toggleFandom(id)}
          >
            {selected ? <Check size={17} /> : <Heart size={17} />}{" "}
            {selected ? t.following : t.follow}
          </button>
          <small>{t.design.localSelection}</small>
        </div>
      </header>
      <FandomConnections
        id={id}
        result={roomsResult}
        summary={community?.description ?? undefined}
      />
      <div className="section-heading" style={{ marginTop: 36 }}>
        <h2>{t.design.discoverFandoms}</h2>
      </div>
      <div className="fandom-grid">
        {fandoms
          .filter((item) => item.category === f.category && item.id !== id)
          .slice(0, 4)
          .map((item) => (
            <FandomCard key={item.id} fandom={item} />
          ))}
      </div>
    </>
  );
}
export type PublicProfile = {
  /** Someone else's page: whom a report is about (migration 3800). */
  reportId?: string;
  username: string;
  display_name: string;
  bio: string;
  created_at?: string;
  /** Null until the profile-media migration is applied. */
  media?: ProfileMediaState | null;
  fandoms?: string[];
  /** Names of community fandoms among them (not in the static catalogue). */
  communityFandoms?: { id: string; name: string; category: Category }[];
  /** Null until the progression migration is applied. */
  progress?: Progress | null;
  /** Time in rooms; null until migration 2900 is applied. */
  stats?: ProfileStats | null;
  self?: boolean;
  /** Your own page: friends, most time together first. */
  friends?: FriendWithTime[] | null;
  /** Someone else's page: seconds the two of you spent together. */
  togetherSeconds?: number | null;
};

/** Hours in rooms, watched together, favourite sites (Point 1 of the redesign). */
function ProfileTime({ profile }: { profile: PublicProfile }) {
  const { t, locale } = useWorkspace();
  const pm = t.profileMedia;
  const stats = profile.stats;
  if (!stats) return null;
  const time = (minutes: number) => formatDuration(minutes, locale);
  return (
    <section
      className="brand-surface profile-time"
      aria-labelledby="profile-time-title"
    >
      <h2 className="section-index" id="profile-time-title">
        {pm.statsTitle}
      </h2>
      {stats.minutes > 0 ? (
        <>
          <dl className="profile-time-numbers">
            <div>
              <dt>{pm.inRooms}</dt>
              <dd>{time(stats.minutes)}</dd>
            </div>
            <div>
              <dt>{pm.watchedTogether}</dt>
              <dd>{time(stats.watch_minutes)}</dd>
            </div>
            {profile.togetherSeconds != null && profile.togetherSeconds > 0 && (
              <div>
                <dt>{pm.withYou}</dt>
                <dd>{time(profile.togetherSeconds / 60)}</dd>
              </div>
            )}
          </dl>
          {stats.sites.length > 0 && (
            <>
              <h3 className="profile-time-subtitle">{pm.topSites}</h3>
              <ul className="profile-sites">
                {stats.sites.map((site) => (
                  <li key={site.host}>
                    <strong>{site.host}</strong>
                    <span>{time(site.minutes)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      ) : (
        <p>{pm.noTimeYet}</p>
      )}
    </section>
  );
}

/** Your friends with the time spent together, on your own profile. */
function ProfileFriends({ friends }: { friends: FriendWithTime[] }) {
  const { t, locale } = useWorkspace();
  const pm = t.profileMedia;
  return (
    <section
      className="brand-surface profile-friends"
      aria-labelledby="profile-friends-title"
    >
      <h2 className="section-index" id="profile-friends-title">
        {pm.friendsTime}
        <span className="profile-fandom-count">{friends.length}</span>
      </h2>
      {friends.length ? (
        <ul className="profile-friend-list">
          {friends.slice(0, 8).map((friend) => (
            <li key={friend.id}>
              <Link href={`/profile/${friend.username}`}>
                <UserAvatar
                  className="friend-avatar"
                  userId={friend.id}
                  name={friend.display_name}
                  available={friend.avatar}
                  version={friend.version}
                />
                <span>
                  <strong>
                    <EmojiText text={friend.display_name} />
                  </strong>
                  <small>
                    {friend.seconds >= 60
                      ? pm.together.replace(
                          "{time}",
                          formatDuration(friend.seconds / 60, locale),
                        )
                      : pm.notTogetherYet}
                  </small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>{t.friends.emptyFriends}</p>
      )}
      <Link href="/friends" className="text-link">
        {pm.allFriends}
      </Link>
    </section>
  );
}
export function ProfilePage({
  profile: stored,
}: {
  profile: PublicProfile | null;
}) {
  const { t, locale } = useWorkspace();
  // Guest bot usernames are reserved, so the name list alone identifies them.
  const profile = stored
    ? localBotName(stored, t.native as Record<string, string>, true)
    : null;
  const d = t.design;
  if (!profile)
    return (
      <>
        <PageIntro
          eyebrow={d.personalEyebrow}
          title={d.publicProfile}
          description={d.profileHint}
          motif="people"
        />
        <StatePanel
          title={d.profileUnavailable}
          description={d.profileUnavailableHint}
          motif="people"
        >
          <Link href="/account" className="button button-primary">
            {t.network.account}
          </Link>
        </StatePanel>
      </>
    );
  const pm = t.profileMedia;
  const joined = profile.created_at
    ? // A full date keeps Russian month names in the right case ("1 ноября").
      new Date(profile.created_at).toLocaleDateString(locale, {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : null;
  const favourites = (profile.fandoms || [])
    .map(
      (id) =>
        fandoms.find((item) => item.id === id) ??
        profile.communityFandoms?.find((item) => item.id === id),
    )
    .filter(
      (item): item is { id: string; name: string; category: Category } =>
        !!item,
    );
  // No fandoms chosen: show the ones watched most instead (from time in rooms).
  const watched = favourites.length
    ? []
    : (profile.stats?.fandoms || []).flatMap((row) => {
        const item = fandoms.find((f) => f.id === row.id);
        return item ? [{ ...item, minutes: row.minutes }] : [];
      });
  const shownFandoms: {
    id: string;
    name: string;
    category: Category;
    minutes?: number;
  }[] = favourites.length ? favourites : watched;
  return (
    <article className="profile-page">
      <ProfileHeader
        media={
          profile.media || {
            userId: "",
            avatar: false,
            banner: false,
            version: null,
          }
        }
        name={profile.display_name}
      >
        <div className="profile-identity">
          <h1>
            <EmojiText text={profile.display_name} />
          </h1>
          <p>
            @{profile.username}
            {joined && (
              <>
                {" · "}
                {pm.memberSince} {joined}
              </>
            )}
          </p>
        </div>
      </ProfileHeader>
      <div className="profile-sections">
        <section className="brand-surface">
          <p className="section-index">{d.about}</p>
          <p style={{ whiteSpace: "pre-wrap" }}>{profile.bio || d.noBio}</p>
        </section>
      </div>
      {/* Task 6: the user's fandoms as poster cards, each opening its page. */}
      <section
        className="brand-surface profile-fandom-section"
        aria-labelledby="profile-fandoms-title"
      >
        <h2 className="section-index" id="profile-fandoms-title">
          {watched.length ? pm.mostWatched : pm.fandoms}
          {shownFandoms.length > 0 && (
            <span className="profile-fandom-count">{shownFandoms.length}</span>
          )}
        </h2>
        {shownFandoms.length ? (
          <ul className="profile-fandom-cards">
            {shownFandoms.map((item) => (
              <li key={item.id}>
                <Link href={`/fandoms/${item.id}`}>
                  <EditorialImage
                    asset={fandomAsset(item)}
                    sizes="(max-width: 600px) 30vw, 140px"
                    className="profile-fandom-poster"
                  />
                  <strong>{item.name}</strong>
                  <span>
                    {item.minutes
                      ? formatDuration(item.minutes, locale)
                      : t[item.category]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p>{pm.noFandoms}</p>
        )}
      </section>
      <ProfileTime profile={profile} />
      {profile.self && profile.friends && (
        <ProfileFriends friends={profile.friends} />
      )}
      {profile.progress && <ProfileProgress progress={profile.progress} />}
      <div className="page-intro-actions">
        <Link href="/network" className="button button-primary">
          {t.network.catalog}
          <ArrowUpRight size={16} />
        </Link>
        {profile.reportId && (
          <ReportButton
            type="user"
            target={profile.reportId}
            name={`${profile.display_name} @${profile.username}`}
            blockUser={profile.reportId}
            className="button button-secondary"
          >
            <Flag size={15} />
            {t.safety.report_user}
          </ReportButton>
        )}
      </div>
    </article>
  );
}
export function OnboardingWelcome({
  configured,
  error = false,
}: {
  configured: boolean;
  error?: boolean;
}) {
  const { t } = useWorkspace();
  const d = t.design;
  return (
    <>
      <PageIntro
        eyebrow={d.personalEyebrow}
        title={d.onboarding}
        description={d.onboardingHint}
        motif="people"
      />
      <div className="brand-duo">
        <StatePanel
          title={d.profileTitle}
          description={error ? t.network.backendError : d.accountGateHint}
          motif="people"
        >
          {configured ? (
            <Link
              href="/login?next=/onboarding"
              className="button button-primary"
            >
              {t.network.login}
              <ArrowUpRight size={16} />
            </Link>
          ) : (
            <BackendNotice />
          )}
          <Link href="/home" className="text-link">
            {t.network.backExplore}
          </Link>
        </StatePanel>
        <aside className="brand-surface">
          <div className="brand-feature-list">
            {[
              {
                title: d.identity,
                body: t.network.profileIntro,
                Icon: UserRound,
              },
              { title: d.interests, body: t.fandomIntro, Icon: Sparkles },
              { title: d.finish, body: t.network.serverIntro, Icon: Users },
            ].map(({ title, body, Icon }) => (
              <div key={title}>
                <Icon size={20} />
                <span>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </span>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </>
  );
}
