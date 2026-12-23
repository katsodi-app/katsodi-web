"use client";
import { matchesSearch } from "@/lib/search";
import { UserAvatar } from "./user-avatar";
import { RoomVinyl } from "./room-vinyl";
import { RoomFullscreen } from "./room-fullscreen";
import { RoomLayout } from "./room-layout";
import Link from "next/link";
import {
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createNetworkRoom,
  joinNetworkRoom,
  createInvite,
  redeemInvite,
  moderateRoom,
  deleteMessage,
  revokeInvite,
  playFromQueue,
  pingRoomOccupancy,
  setRoomPresence,
} from "@/lib/server/room-actions";
import {
  initialResult,
  inviteTokenSchema,
  type ActionResult,
} from "@/lib/server/contracts";
import { REVALIDATE_EVENT } from "@/lib/platform/desktop";
import type {
  NetworkRoom,
  RoomSnapshot,
  InviteMeta,
} from "@/lib/server/network-data";
import { contentLocale } from "@/lib/i18n";
import { Emoji, EmojiText } from "./emoji";
import { useWorkspace } from "./workspace-provider";
import { ActionStatus, BackendNotice } from "./account-forms";
import { FandomPicker } from "./fandom-picker";
import { roomPaletteStyle } from "./room-card";
import {
  RoomCreationHeading,
  RoomCreationPreview,
  RoomFormatPicker,
  RoomVisibilityPicker,
  MusicRoomGuide,
  MusicModePicker,
} from "./room-creation-design";
import {
  MembersQueueSetting,
  MusicModeSetting,
  useOwnTrack,
} from "./music-mode";
import { Cover } from "./room-card";
import { fandoms } from "@/lib/fandoms";
import {
  MomentBar,
  MomentsProvider,
  useReadyReport,
  useRoomMoments,
} from "./room-moments";
import { ReportButton } from "./report-button";
import { GuestEntry, GuestsSetting } from "./guest-entry";
import { admitsGuests } from "@/lib/guests";
import { ChatComposer } from "./chat-composer";
import { ChatSticker } from "./chat-sticker";
import { RoomSourceForm } from "./room-source-form";
import { RoomStage } from "./room-stage";
import { VoiceLounge } from "./voice-lounge";
import { RoomQueue } from "./room-queue";
import { SharedBrowser } from "./shared-browser";
import { RoomWebsite } from "./room-website";
import { DemoStage } from "./demo-stage";
import { RoomSearch } from "./room-search";
import { RoomServices } from "./room-services";
import { KIcon, type IconName } from "./icons/k-icon";
import { isStickerId } from "@/lib/chat-media";
import * as Tabs from "@radix-ui/react-tabs";
import {
  mergeRoomSnapshot,
  nearBottom,
  roomPollDelay,
  roomSignature,
} from "@/lib/room-sync";
import { useRoomSignal } from "@/lib/room-signal";
import { pingRoomPresence } from "@/lib/server/progression-actions";
import { PageIntro, StatePanel } from "./page-design";
import { authorColor } from "@/lib/annotations";
import { localBotName } from "@/lib/bot-names";
import {
  mergeTaste,
  recommendRooms,
  type Recommendation,
} from "@/lib/recommend";
import {
  parseTaste,
  tasteCookie,
  tasteSignals,
  recordVisit,
} from "@/lib/taste";
import { useConsent } from "@/lib/consent";
import type { RecommendationInputs } from "@/lib/server/recommendations";
import type { CSSProperties } from "react";
import {
  Trash2,
  MessageCircle,
  Users,
  ArrowLeft,
  ListMusic,
  Film,
  MonitorPlay,
} from "lucide-react";

/** The room's main tabs, in the apps' order. */
type StageMode = "player" | "services" | "demo" | "browser" | "search";
const HIDE_BOTS_KEY = "katsodi.room.hideBots";

/** The browser's katsodi_taste cookie, or null. */
function tasteFromCookie() {
  const prefix = `${tasteCookie}=`;
  const found = document.cookie.split("; ").find((c) => c.startsWith(prefix));
  return found
    ? parseTaste(decodeURIComponent(found.slice(prefix.length)))
    : null;
}

/** A reason key with its values, said in the reader's language. */
function reasonText(
  t: ReturnType<typeof useWorkspace>["t"],
  reason: Recommendation["reason"],
) {
  const values: Record<string, string> = { ...reason.values };
  if (values.category)
    values.category =
      (t as unknown as Record<string, string>)[values.category] ||
      values.category;
  let text: string = t.network[reason.key];
  for (const [k, v] of Object.entries(values)) text = text.replace(`{${k}}`, v);
  return text;
}

/**
 * "For you": rooms ranked by recommendRooms from the account's history, the
 * katsodi_taste cookie (only with consent), who is in each room now and the
 * reader's language. Ranked after hydration, where language and cookie are known.
 */
function ForYou({
  rooms,
  inputs,
  userId,
  ready,
}: {
  rooms: NetworkRoom[];
  inputs: RecommendationInputs;
  userId: string | null;
  ready: boolean;
}) {
  const { t, locale, state } = useWorkspace();
  const consent = useConsent();
  const followed = state.followed;
  const personal = consent?.personalization === true;
  const [picked, setPicked] = useState<Recommendation[]>([]);
  useEffect(() => {
    if (!ready) return;
    const taste = mergeTaste(
      inputs.account,
      personal ? tasteSignals(tasteFromCookie()) : null,
    );
    // Fandoms followed on this device count like followed ones on the account.
    for (const id of followed)
      if (!taste.followed.includes(id)) taste.followed.push(id);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Ranked once the browser's language and cookie are known.
    setPicked(
      recommendRooms(rooms, {
        taste,
        live: inputs.live,
        // Room language is told from the script: Polish rooms read as Latin.
        locale: contentLocale(locale),
        userId,
        limit: 6,
        fandomName: (id) => fandoms.find((f) => f.id === id)?.name,
      }),
    );
  }, [ready, rooms, inputs, userId, locale, personal, followed]);
  if (!picked.length) return null;
  const n = t.network;
  return (
    <section className="for-you" aria-labelledby="for-you-title">
      <div className="for-you-head">
        <h2 id="for-you-title">{n.forYou}</h2>
        <p>
          {inputs.account || personal ? n.forYouHint : n.forYouGuestHint}{" "}
          <Link href="/cookies#preferences" className="text-link">
            {t.consent.preferences}
          </Link>
        </p>
      </div>
      <ul className="for-you-list">
        {picked.map(({ room, reason }) => (
          <li key={room.id} style={roomPaletteStyle(room.fandom_id)}>
            <Link href={`/room/${room.id}`}>
              <Cover art={room.art} fandomId={room.fandom_id} />
              <span>
                <strong>
                  <EmojiText text={room.name} />
                </strong>
                <small>{reasonText(t, reason)}</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function NetworkCatalog({
  rooms,
  configured,
  signedIn,
  userId = null,
  recommendations,
  error = false,
}: {
  rooms: NetworkRoom[];
  configured: boolean;
  signedIn: boolean;
  userId?: string | null;
  recommendations?: RecommendationInputs;
  error?: boolean;
}) {
  const { t } = useWorkspace();
  const n = t.network;
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState("all");
  // Clock for inactive rooms' deletion countdown, advanced each minute.
  const [now, setNow] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The clock is read after hydration.
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const filteredRooms = rooms.filter(
    (room) =>
      (format === "all" || room.format === format) &&
      matchesSearch(query, room.name, room.description),
  );
  return (
    <>
      <PageIntro
        eyebrow={t.design.roomsEyebrow}
        title={n.serverTitle}
        description={t.design.sharedHint}
        motif="rooms"
      >
        <Link
          className="button button-primary"
          href={signedIn ? "/network/create" : "/login?next=/network"}
        >
          {signedIn ? n.newRoom : n.login}
        </Link>
      </PageIntro>
      <div className="room-format-choices">
        <Link href="/network/create?format=music">
          <ListMusic size={24} />
          <strong>{t.musicLibrary.musicRoom}</strong>
          <span>{t.musicLibrary.musicRoomHint}</span>
        </Link>
        <Link href="/network/create?format=video">
          <Film size={24} />
          <strong>{t.musicLibrary.videoRoom}</strong>
          <span>{t.musicLibrary.videoRoomHint}</span>
        </Link>
      </div>
      {!configured ? (
        <BackendNotice />
      ) : error ? (
        <p className="notice" role="alert">
          {n.backendError}
        </p>
      ) : (
        <>
          {recommendations && !query && format === "all" && (
            <ForYou
              rooms={rooms}
              inputs={recommendations}
              userId={userId}
              ready={now > 0}
            />
          )}
          <div className="filter-bar">
            <div className="chips">
              {(["all", "video", "music"] as const).map((key) => (
                <button
                  key={key}
                  className={`chip ${format === key ? "active" : ""}`}
                  aria-pressed={format === key}
                  onClick={() => setFormat(key)}
                >
                  {t[key]}
                </button>
              ))}
            </div>
            <label className="search-box">
              <span className="sr-only">{t.search}</span>
              <input
                placeholder={t.search}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          </div>
          <div className="room-grid">
            {filteredRooms.map((room) => (
              <article
                className="room-card palette-room-card network-room-card"
                key={room.id}
                style={roomPaletteStyle(room.fandom_id)}
              >
                <Link href={`/room/${room.id}`}>
                  <Cover art={room.art} fandomId={room.fandom_id} />
                  <h2>
                    <EmojiText text={room.name} />
                  </h2>
                </Link>
                <p>{room.description}</p>
                <div className="network-room-tags">
                  <span>{t[room.format]}</span>
                  <span>{t[room.visibility]}</span>
                  <span>{n.serverBadge}</span>
                  <span>
                    {fandoms.find((item) => item.id === room.fandom_id)?.name ||
                      t.roomStudio.other}
                  </span>
                </div>
                {room.inactive_at && room.last_occupied_at && now > 0 && (
                  <span className="pill room-inactive">
                    {n.roomInactive} ·{" "}
                    {n.roomDeletesIn.replace(
                      "{minutes}",
                      String(
                        Math.max(
                          1,
                          Math.ceil(
                            (Date.parse(room.last_occupied_at) +
                              30 * 60000 -
                              now) /
                              60000,
                          ),
                        ),
                      ),
                    )}
                  </span>
                )}
              </article>
            ))}
          </div>
          {!filteredRooms.length && (
            <StatePanel
              title={rooms.length ? t.noResults : n.noRooms}
              description={t.design.sharedHint}
              motif="people"
            >
              <Link
                className="button button-primary"
                href={signedIn ? "/network/create" : "/login?next=/network"}
              >
                {signedIn ? n.newRoom : n.login}
              </Link>
            </StatePanel>
          )}
        </>
      )}
      <Link href="/rooms" className="text-link">
        {n.localDrafts}
      </Link>
    </>
  );
}
export function NetworkCreate({
  initialFandom = "",
  initialFormat = "video",
  importUrl = "",
  configured,
  signedIn,
}: {
  configured: boolean;
  signedIn: boolean;
  initialFandom?: string;
  initialFormat?: "video" | "music";
  /** A playlist or track to queue once the music room exists. */
  importUrl?: string;
}) {
  const { t } = useWorkspace();
  const n = t.network;
  const [format, setFormat] = useState<string>(initialFormat);
  // Music rooms: chosen by the owner, no default (migration 3400).
  const [musicMode, setMusicMode] = useState<"" | "synced" | "own">("");
  const [draft, setDraft] = useState({
    fandomId: initialFandom,
    name: "",
    description: "",
    visibility: "public",
    url: "",
  });
  const [result, submit, pending] = useActionState(
    createNetworkRoom,
    initialResult,
  );
  return (
    <section className="form-page room-studio-page">
      <RoomCreationHeading title={n.newRoom} />
      <div className="create-layout">
        <div>
          {!configured ? (
            <BackendNotice />
          ) : !signedIn ? (
            <Link
              href={`/login?next=${encodeURIComponent(`/network/create${initialFandom ? `?fandom=${initialFandom}` : ""}`)}`}
              className="button button-primary"
            >
              {n.login}
            </Link>
          ) : (
            <form action={submit} className="form-card">
              <RoomFormatPicker value={format} onChange={setFormat} />
              <label>
                {t.name}
                <input
                  name="name"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  minLength={3}
                  maxLength={80}
                  required
                />
              </label>
              <label>
                {t.description}
                <textarea
                  name="description"
                  maxLength={500}
                  value={draft.description}
                  onChange={(e) =>
                    setDraft({ ...draft, description: e.target.value })
                  }
                />
              </label>
              <p className="form-hint">
                {format === "music"
                  ? t.musicLibrary.musicRoomHint
                  : t.musicLibrary.videoRoomHint}
              </p>
              {importUrl && format === "music" && (
                <p className="form-hint">
                  <input type="hidden" name="import" value={importUrl} />
                  {n.importAfterCreate} <code>{importUrl}</code>
                </p>
              )}
              <RoomVisibilityPicker
                value={draft.visibility}
                onChange={(visibility) => setDraft({ ...draft, visibility })}
              />
              <FandomPicker
                value={draft.fandomId}
                onChange={(fandomId) => setDraft({ ...draft, fandomId })}
              />
              <label>
                {format === "music" ? t.roomStudio.musicSource : t.source}
                <input
                  value={draft.url}
                  onChange={(e) => setDraft({ ...draft, url: e.target.value })}
                  name="url"
                  type="url"
                  placeholder="https://…"
                  maxLength={2048}
                />
              </label>
              <input
                type="hidden"
                name="art"
                value={format === "music" ? "wave" : "orbit"}
              />
              {format !== "music" && <p>{t.player.sourceHint}</p>}
              {format === "music" && (
                <MusicModePicker value={musicMode} onChange={setMusicMode} />
              )}
              {format === "music" && <MusicRoomGuide />}
              <button
                className="button button-primary"
                disabled={pending || (format === "music" && musicMode === "")}
              >
                {pending ? n.pending : n.newRoom}
              </button>
              <ActionStatus result={result} />
            </form>
          )}
        </div>
        <RoomCreationPreview
          {...draft}
          format={format}
          visibility={draft.visibility as "public" | "private"}
        />
      </div>
    </section>
  );
}
function RoomAction({
  room,
  user,
  operation,
  children,
}: {
  room: string;
  user: string;
  operation: string;
  children: React.ReactNode;
}) {
  const { t } = useWorkspace();
  const [result, submit, pending] = useActionState(moderateRoom, initialResult);
  return (
    <form
      action={submit}
      onSubmit={(event) => {
        if (!window.confirm(t.network.confirmModeration))
          event.preventDefault();
      }}
    >
      <input type="hidden" name="room" value={room} />
      <input type="hidden" name="user" value={user} />
      <input type="hidden" name="operation" value={operation} />
      <button
        className="button button-secondary button-small"
        disabled={pending}
      >
        {children}
      </button>
      <ActionStatus result={result} />
    </form>
  );
}
/** Folded words of someone the viewer blocked; one press shows them. */
function BlockedMessage({ children }: { children: ReactNode }) {
  const { t } = useWorkspace();
  const [shown, setShown] = useState(false);
  if (shown) return children;
  return (
    <p className="message-blocked">
      {t.safety.blockedMessage}{" "}
      <button
        type="button"
        className="text-link"
        onClick={() => setShown(true)}
      >
        {t.safety.showBlocked}
      </button>
    </p>
  );
}
function DeleteMessage({ id }: { id: string }) {
  const { t } = useWorkspace();
  const [result, submit, pending] = useActionState(
    deleteMessage,
    initialResult,
  );
  return (
    <form action={submit}>
      <input name="message" type="hidden" value={id} />
      <button
        disabled={pending}
        className="text-link"
        aria-label={t.network.deleteMessage}
      >
        <Trash2 size={13} />
      </button>
      <ActionStatus result={result} />
    </form>
  );
}
function RevokeInvitation({
  id,
  onSuccess,
}: {
  id: string;
  onSuccess?: () => void;
}) {
  const { t } = useWorkspace();
  const [result, submit, pending] = useActionState(
    async (prev: ActionResult, form: FormData) => {
      const response = await revokeInvite(prev, form);
      if (response.status === "success") onSuccess?.();
      return response;
    },
    initialResult,
  );
  return (
    <form action={submit}>
      <input type="hidden" name="invite" value={id} />
      <button
        className="button button-secondary button-small"
        disabled={pending || result.status === "success"}
      >
        {result.status === "success" ? t.network.revoked : t.network.revoke}
      </button>
      {result.status === "error" && <ActionStatus result={result} />}
    </form>
  );
}
function IssuedInvite({
  invite,
  origin,
}: {
  invite: { id: string; token: string };
  origin: string;
}) {
  const { t } = useWorkspace();
  const [revoked, setRevoked] = useState(false);
  return (
    <>
      {!revoked && (
        <>
          <label>
            {t.network.inviteLink}
            <input
              readOnly
              value={origin + "/join#" + invite.token}
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <p>{t.network.copyHint}</p>
        </>
      )}
      <RevokeInvitation id={invite.id} onSuccess={() => setRevoked(true)} />
    </>
  );
}
function InvitePanel({
  room,
  invites,
}: {
  room: string;
  invites: InviteMeta[];
}) {
  const { t, locale } = useWorkspace();
  const n = t.network;
  const [result, submit, pending] = useActionState(createInvite, initialResult);
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Read the current browser origin after hydration.
    setOrigin(window.location.origin);
  }, []);
  return (
    <section className="form-card">
      <h2>{n.invite}</h2>
      <p>{n.inviteHint}</p>
      <form action={submit}>
        <input type="hidden" name="room" value={room} />
        <button className="button button-secondary" disabled={pending}>
          {n.invite}
        </button>
      </form>
      <ActionStatus result={result} />
      {result.invite && (
        <IssuedInvite
          key={result.invite.id}
          invite={result.invite}
          origin={origin}
        />
      )}
      <ul className="invite-list">
        {invites
          .filter((invite) => invite.id !== result.invite?.id)
          .map((invite) => (
            <li key={invite.id}>
              <time dateTime={invite.expires_at}>
                {new Date(invite.expires_at).toLocaleString(locale, {
                  timeZone: "UTC",
                })}{" "}
                UTC
              </time>
              <span>
                {invite.uses}/{invite.max_uses}
              </span>
              <RevokeInvitation id={invite.id} />
            </li>
          ))}
      </ul>
    </section>
  );
}
function ChatImage({ id }: { id: string }) {
  const { t } = useWorkspace();
  const [failed, setFailed] = useState(false);
  return failed ? (
    <p className="chat-image-unavailable">{t.network.imageUnavailable}</p>
  ) : (
    <a
      href={`/api/chat-images/${id}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t.network.openImage}
      className="chat-image-link"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- Authenticated no-store image endpoint must not go through the public Next optimizer. */}
      <img
        src={`/api/chat-images/${id}`}
        alt={t.network.chatImage}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </a>
  );
}
export function SharedRoom({
  initial,
  creationImportFailed = false,
  guestEntry = false,
}: {
  /** This public room admits people without an account (migration 3900). */
  guestEntry?: boolean;
  initial: RoomSnapshot;
  creationImportFailed?: boolean;
}) {
  const { t, locale, currentRoom, setCurrentRoom } = useWorkspace();
  const n = t.network;
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(initial);
  // When the current snapshot arrived; anchors playback extrapolation.
  const [receivedAt, setReceivedAt] = useState(() => performance.now());
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [tab, setTab] = useState<"chat" | "people">("chat");
  const [stageChoice, setStageChoice] = useState<"auto" | StageMode>("auto");
  // A link the player could not show, handed to the Browser or Screen tab.
  const [browserPrefill, setBrowserPrefill] = useState("");
  const [demoPrefill, setDemoPrefill] = useState("");
  // The message a reply answers, and the one whose text was just copied.
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  // "Hide bot messages": this device's own choice, kept between visits.
  const [hideBots, setHideBots] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Stored on this device only; the server cannot know it.
      setHideBots(localStorage.getItem(HIDE_BOTS_KEY) === "1");
    } catch {}
  }, []);
  const changeHideBots = useCallback((hide: boolean) => {
    setHideBots(hide);
    try {
      localStorage.setItem(HIDE_BOTS_KEY, hide ? "1" : "0");
    } catch {}
  }, []);
  // Stable, so panels can request a refresh from effects without loops.
  const refreshRoom = useCallback(() => setRefresh((value) => value + 1), []);
  // Presence heartbeat for XP: joined members of an open room, visible tab
  // only. The server counts at most one minute per 50 seconds.
  const presenceActive =
    !!snapshot?.joined && !snapshot.room.closed_at && !!snapshot.userId;
  useEffect(() => {
    if (!presenceActive) return;
    const ping = () => {
      if (document.hidden) return;
      const form = new FormData();
      form.set("room", initial.room.id);
      void pingRoomPresence(initialResult, form).catch(() => {});
    };
    ping();
    const timer = window.setInterval(ping, 60000);
    return () => window.clearInterval(timer);
  }, [presenceActive, initial.room.id]);
  // Occupancy (Task 3.1): the room stays alive while its page is open, in
  // any tab state; 10 empty minutes mark it inactive, 30 delete it.
  useEffect(() => {
    if (!presenceActive) return;
    const ping = () => {
      const form = new FormData();
      form.set("room", initial.room.id);
      void pingRoomOccupancy(initialResult, form).catch(() => {});
    };
    ping();
    const timer = window.setInterval(ping, 30000);
    return () => window.clearInterval(timer);
  }, [presenceActive, initial.room.id]);
  // One room at a time (migration 3100): opening the room takes the
  // person out of any other room's list; closing the page takes them out
  // of this one (a closed tab drops out after 2 minutes without pings).
  useEffect(() => {
    if (!presenceActive) return;
    const send = (present: boolean) => {
      const form = new FormData();
      form.set("room", initial.room.id);
      form.set("present", present ? "true" : "false");
      void setRoomPresence(initialResult, form).catch(() => {});
    };
    send(true);
    return () => send(false);
  }, [presenceActive, initial.room.id]);
  // Host's player ended: start the next queued link (once per 5 seconds).
  const lastAdvance = useRef(0);
  const advanceQueue = useCallback(async () => {
    if (Date.now() - lastAdvance.current < 5000) return;
    lastAdvance.current = Date.now();
    const form = new FormData();
    form.set("room", initial.room.id);
    const result = await playFromQueue(initialResult, form);
    if (result.status === "success") refreshRoom();
  }, [initial.room.id, refreshRoom]);
  const [joinResult, join, pending] = useActionState(
    joinNetworkRoom,
    initialResult,
  );
  const roomId = initial.room.id;
  // Remembers the visit for "For you" (only with personalization consent).
  useEffect(() => {
    recordVisit({
      roomId: initial.room.id,
      fandomId: initial.room.fandom_id,
      url: initial.room.url,
      format: initial.room.format,
    });
  }, [
    initial.room.id,
    initial.room.fandom_id,
    initial.room.url,
    initial.room.format,
  ]);
  // Latest applied snapshot, read by the poller to build its `after` cursor.
  const current = useRef<RoomSnapshot | null>(initial);
  // Realtime signals trigger an immediate refresh; polling remains the
  // fallback and slows down while the subscription is live.
  const refreshNow = useRef<() => void>(() => {});
  const moments = useRoomMoments({
    roomId,
    fromRoom: snapshot?.moments,
    userId: snapshot?.userId ?? null,
  });
  const reportReady = useReadyReport(
    roomId,
    presenceActive && !!snapshot?.moments,
  );
  const live = useRoomSignal(
    roomId,
    () => refreshNow.current(),
    moments.refresh,
  );
  const liveRef = useRef(live);
  useEffect(() => {
    liveRef.current = live;
  }, [live]);
  useEffect(() => {
    const controller = new AbortController();
    let stopped = false;
    let inFlight = false;
    let again = false;
    // Polls in a row that brought nothing new, and whether a video plays.
    let quiet = 0;
    let signature = "";
    let playing = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const request = (after?: string) =>
      fetch(
        `/api/rooms/${roomId}${after ? `?after=${encodeURIComponent(after)}` : ""}`,
        { cache: "no-store", signal: controller.signal },
      );
    const load = async () => {
      if (inFlight) {
        // A signal during a refresh must not be lost: run once more after.
        again = true;
        return;
      }
      inFlight = true;
      again = false;
      clearTimeout(timer);
      try {
        const after = current.current?.messages.at(-1)?.id;
        let response = await request(after);
        let data: RoomSnapshot | null = response.ok
          ? await response.json()
          : null;
        let next = data && mergeRoomSnapshot(current.current, data);
        if (data && !next) {
          // The delta did not line up with what is on screen: resync fully.
          response = await request();
          data = response.ok ? await response.json() : null;
          next = data;
        }
        if (stopped) return;
        if (!next) {
          // Only lost access hides the room; transient failures keep the last
          // snapshot so chat stays readable and the voice call stays mounted.
          if (response.status === 404 || response.status === 401) {
            current.current = null;
            setSnapshot(null);
            setError("access");
          } else setError("network");
          return;
        }
        const seen = roomSignature(next);
        quiet = seen === signature ? quiet + 1 : 0;
        signature = seen;
        playing = next.playback?.state === "playing";
        current.current = next;
        setSnapshot(next);
        setReceivedAt(performance.now());
        setError("");
      } catch {
        if (!stopped) setError("network");
      } finally {
        inFlight = false;
        // Hidden tabs stop polling; becoming visible refreshes immediately.
        if (!stopped && !document.hidden)
          timer = setTimeout(
            load,
            again ? 0 : roomPollDelay(liveRef.current, quiet, playing),
          );
      }
    };
    const visibility = () => {
      if (document.hidden) clearTimeout(timer);
      else void load();
    };
    document.addEventListener("visibilitychange", visibility);
    // The desktop shell asks for a fresh snapshot after the computer wakes.
    window.addEventListener(REVALIDATE_EVENT, visibility);
    refreshNow.current = () => {
      if (!stopped && !document.hidden) void load();
    };
    void load();
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener(REVALIDATE_EVENT, visibility);
      controller.abort();
      clearTimeout(timer);
    };
  }, [roomId, refresh]);
  const chat = useRef<HTMLOListElement>(null);
  // Follow new messages only while the reader is at the bottom (or just sent
  // one); someone scrolled up to read history is not pulled away.
  const following = useRef(true);
  const last = snapshot?.messages.at(-1);
  const lastId = last?.id;
  const lastIsMine = !!last && last.sender_id === snapshot?.userId;
  useEffect(() => {
    if (!following.current && !lastIsMine) return;
    chat.current?.scrollTo({ top: chat.current.scrollHeight });
    following.current = true;
  }, [lastId, lastIsMine]);
  // The bottom dock follows the room the user is in, on every page; it
  // disappears when they leave, are removed or the room closes.
  const dockId =
    snapshot?.joined && !snapshot.room.closed_at ? snapshot.room.id : null;
  const dockTitle = snapshot?.room.name ?? "";
  const dockArt = snapshot?.room.art ?? "orbit";
  const dockFandom = snapshot?.room.fandom_id;
  const pageRoom = initial.room.id;
  const currentId = currentRoom?.id;
  useEffect(() => {
    if (dockId)
      setCurrentRoom({
        id: dockId,
        title: dockTitle,
        kind: "shared",
        art: dockArt,
        fandomId: dockFandom,
      });
    else if (currentId === pageRoom) setCurrentRoom(null);
  }, [
    dockId,
    dockTitle,
    dockArt,
    dockFandom,
    currentId,
    pageRoom,
    setCurrentRoom,
  ]);
  // Before the early return: a hook runs on every render.
  const ownTrack = useOwnTrack(initial.room.id, snapshot?.queue ?? []);
  if (!snapshot)
    return (
      <p role="alert" className="notice">
        {n.unavailable}
      </p>
    );
  const { room, members, messages, userId, joined } = snapshot;
  // Guest bots by their names in this language (src/lib/bot-names.ts).
  const profiles = snapshot.profiles.map((p) =>
    localBotName(p, t.native as Record<string, string>),
  );
  const mine = members.find((m) => m.user_id === userId);
  const canHost = mine?.role === "owner" || mine?.role === "moderator";
  // Music rooms: members add and play tracks unless the hosts keep that to
  // themselves (migration 3500; open when the column is absent).
  const membersQueue = room.members_queue !== false;
  // Without an account (migration 3900): watches, chats and reacts.
  const guest = !!profiles.find((p) => p.id === userId)?.is_guest;
  const canSwitch =
    canHost ||
    (!guest &&
      room.format === "music" &&
      mine?.status === "active" &&
      membersQueue);
  const profilesById = new Map(
    profiles.map((profile) => [profile.id, profile]),
  );
  const nameOf = (id: string) => profilesById.get(id)?.display_name || n.member;
  const active = joined ? tab : "chat";
  const open = joined && !room.closed_at;
  const video = room.format !== "music";
  // Music rooms where everyone plays for themselves (migration 3400): the
  // queue stays shared, the player is this person's own.
  const musicMode = room.music_mode ?? "synced";
  const ownMusic = !video && musicMode === "own";
  // Shared browser: hosted only where it is configured (Hyperbeam); the tab
  // itself is there for every open video room, with "Open on each device".
  const browserAvailable = video && open && snapshot.browser !== undefined;
  // Room website ("Open on each device"): when its migration is applied.
  const siteAvailable = video && open && snapshot.site !== undefined;
  // Link demos: shown when LiveKit and the demo migration are available.
  const demoAvailable = open && !guest && snapshot.demo !== undefined;
  const demoRunning =
    !guest && !!snapshot.demo && snapshot.demo.status !== "pending";
  // Reports came with migration 3800, and so did the list of blocked people.
  const canReport = !!userId && snapshot.blocked !== undefined;
  const blocked = new Set(snapshot.blocked);
  const hostIds = members
    .filter((m) => m.role === "owner" || m.role === "moderator")
    .map((m) => m.user_id);
  // One order on every device: Player, Services, Screen, Browser, Search.
  const modes: StageMode[] = [
    "player",
    ...(video && open && !guest ? (["services"] as const) : []),
    ...(demoAvailable ? (["demo"] as const) : []),
    ...(video && open ? (["browser"] as const) : []),
    ...(video && open && !guest && snapshot.queue ? (["search"] as const) : []),
  ];
  const auto: StageMode = demoRunning
    ? "demo"
    : snapshot.browser || (snapshot.site && !room.url)
      ? "browser"
      : "player";
  const chosen = stageChoice === "auto" ? auto : stageChoice;
  const stage = modes.includes(chosen) ? chosen : "player";
  const modeLabel: Record<StageMode, string> = {
    player: n.stagePlayer,
    services: t.native.stageServices,
    demo: t.native.stageScreen,
    browser: n.stageBrowser,
    search: n.stageSearch,
  };
  const modeIcon: Record<StageMode, IconName> = {
    player: video ? "video" : "music",
    services: "library",
    demo: "monitor",
    browser: "globe",
    search: "search",
  };
  const modeLive: Record<StageMode, boolean> = {
    player: false,
    services: false,
    demo: demoRunning,
    browser: !!snapshot.browser || !!snapshot.site,
    search: false,
  };
  // A link the player cannot show goes to the tab that can, filled in.
  const toScreen = demoAvailable
    ? (url: string) => {
        setDemoPrefill(url);
        setStageChoice("demo");
      }
    : undefined;
  const toBrowser =
    video && open
      ? (url: string) => {
          setBrowserPrefill(url);
          setStageChoice("browser");
        }
      : undefined;
  const isBot = (id: string) => !!profilesById.get(id)?.is_bot;
  const shownMessages = hideBots
    ? messages.filter((message) => !isBot(message.sender_id))
    : messages;
  const messagesById = new Map(
    messages.map((message) => [message.id, message]),
  );
  // Replies need migration 3000: rows then carry reply_to (null or an id).
  const canReply =
    !room.closed_at && messages.some((m) => m.reply_to !== undefined);
  const shortText = (message: (typeof messages)[number]) =>
    message.kind === "image"
      ? n.chatPictureShort
      : message.kind === "sticker"
        ? n.chatStickerShort
        : message.body.length > 90
          ? `${message.body.slice(0, 90)}…`
          : message.body;
  const replying = replyTo ? messagesById.get(replyTo) : undefined;
  const avatarOf = (id: string) => (
    <UserAvatar
      className="message-avatar"
      userId={id}
      name={nameOf(id)}
      available={!!profilesById.get(id)?.avatar_path}
      version={profilesById.get(id)?.media_updated_at}
    />
  );
  // Right under the picture of whichever tab is open: reactions also fly
  // over a shown screen and the shared browser.
  const momentBar = open && !ownMusic && (
    <MomentBar
      moments={moments}
      roomId={room.id}
      source={stage === "player" ? room.url : ""}
      memberIds={members.map((m) => m.user_id).filter((id) => !isBot(id))}
      userId={userId}
      nameOf={nameOf}
      canHost={canHost}
      automatic={snapshot.playback !== undefined}
      onChanged={refreshRoom}
    />
  );
  return (
    <RoomFullscreen>
      <div className="room-workspace">
        {creationImportFailed && (
          <p role="alert" className="error">
            {n.creationImportFailed}
          </p>
        )}
        <header className="room-bar">
          <RoomVinyl fandomId={room.fandom_id} />
          <Link
            href="/network"
            className="room-bar-back"
            aria-label={n.catalog}
            title={n.catalog}
          >
            <ArrowLeft size={18} />
          </Link>
          <div className="room-bar-title">
            <h1>
              <EmojiText text={room.name} />
            </h1>
            {room.description && <p>{room.description}</p>}
          </div>
          <div className="room-bar-meta">
            <span className="room-chip">
              {n.serverBadge} · {t[room.visibility]}
            </span>
            {room.closed_at && (
              <span className="room-chip room-chip-closed">{n.closed}</span>
            )}
            {joined && (
              <span className="room-chip">
                <Users size={14} />
                {members.length}
              </span>
            )}
            {canReport && room.owner_id !== userId && (
              <ReportButton
                type="room"
                target={room.id}
                name={room.name}
                className="room-bar-report"
              />
            )}
          </div>
        </header>
        {error === "network" && (
          <p role="status" className="notice room-notice">
            {n.refreshFailed}
          </p>
        )}
        <RoomLayout>
          <MomentsProvider
            moments={moments}
            roomId={room.id}
            userId={userId}
            nameOf={nameOf}
            onStarted={refreshRoom}
          >
            <div className="room-main">
              {demoAvailable &&
                canHost &&
                snapshot.demo?.status === "pending" &&
                snapshot.demo.user_id !== userId &&
                stage !== "demo" && (
                  <div className="demo-request-bar" role="status">
                    <MonitorPlay size={17} />
                    <span>
                      <strong>{nameOf(snapshot.demo.user_id)}</strong>{" "}
                      {n.demoPendingHost}
                    </span>
                    <button
                      type="button"
                      className="button button-small button-primary"
                      onClick={() => setStageChoice("demo")}
                    >
                      {n.demoReview}
                    </button>
                  </div>
                )}
              {guest && snapshot.demo && snapshot.demo.status !== "pending" && (
                <p className="notice" role="status">
                  {t.guests.demo}
                </p>
              )}
              {modes.length > 1 && (
                <div
                  className="stage-switch"
                  role="group"
                  aria-label={n.stageTabsLabel}
                >
                  {modes.map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={stage === mode}
                      onClick={() => setStageChoice(mode)}
                    >
                      <KIcon
                        name={modeIcon[mode]}
                        size={15}
                        filled={stage === mode}
                      />
                      {modeLabel[mode]}
                      {modeLive[mode] && (
                        <span className="stage-live" aria-hidden="true" />
                      )}
                    </button>
                  ))}
                </div>
              )}
              <div className="stage-pane" hidden={stage !== "player"}>
                {room.format === "music" && <MusicRoomGuide />}
                {!video && open && canHost && (
                  <div className="music-room-settings">
                    <MusicModeSetting
                      roomId={room.id}
                      mode={musicMode}
                      onChanged={refreshRoom}
                    />
                    {room.members_queue !== undefined && (
                      <MembersQueueSetting
                        roomId={room.id}
                        open={membersQueue}
                        onChanged={refreshRoom}
                      />
                    )}
                  </div>
                )}
                {ownMusic && open && !ownTrack.track && (
                  <p className="form-hint own-music-hint">{n.ownMusicEmpty}</p>
                )}
                <RoomStage
                  fandomId={room.fandom_id}
                  art={room.art}
                  format={room.format}
                  url={ownMusic ? (ownTrack.track?.url ?? "") : room.url}
                  roomId={room.id}
                  enabled={joined && !room.closed_at}
                  sync={
                    ownMusic
                      ? {
                          roomUrl: ownTrack.track?.url ?? "",
                          playback: null,
                          receivedAt,
                          canControl: true,
                          personal: true,
                          onEnded: ownTrack.ended,
                        }
                      : {
                          roomUrl: room.url,
                          playback: snapshot.playback,
                          receivedAt,
                          // Music rooms: any member controls playback (migration 2200).
                          canControl: canSwitch,
                          onReady: reportReady,
                          onEnded:
                            canSwitch && snapshot.queue?.length
                              ? advanceQueue
                              : undefined,
                        }
                  }
                />
                {stage === "player" && momentBar}
                {open && snapshot.queue && (
                  <section
                    className="room-player-queue"
                    aria-label={n.tabQueue}
                  >
                    <RoomQueue
                      roomId={room.id}
                      queue={snapshot.queue}
                      canHost={canHost}
                      userId={userId}
                      onChanged={refreshRoom}
                      format={video ? "video" : "music"}
                      onUseScreen={toScreen}
                      onUseBrowser={toBrowser}
                      own={ownMusic ? ownTrack.own : undefined}
                      membersQueue={membersQueue}
                      guest={guest}
                    />
                  </section>
                )}
                {open && canSwitch && !ownMusic && (
                  <RoomSourceForm
                    id={room.id}
                    music={room.format === "music"}
                    url={room.url}
                    available={room.source_updated_at !== undefined}
                  />
                )}
              </div>
              {modes.includes("services") && (
                <div className="stage-pane" hidden={stage !== "services"}>
                  <RoomServices
                    roomId={room.id}
                    canHost={canHost}
                    onDone={() => {
                      refreshRoom();
                      setStageChoice("player");
                    }}
                    onUseScreen={toScreen}
                    onUseBrowser={toBrowser}
                  />
                </div>
              )}
              {demoAvailable && (
                <div className="stage-pane" hidden={stage !== "demo"}>
                  <DemoStage
                    roomId={room.id}
                    demo={snapshot.demo ?? null}
                    userId={userId ?? ""}
                    canHost={canHost}
                    hostIds={hostIds}
                    active={stage === "demo"}
                    nameOf={nameOf}
                    onChanged={refreshRoom}
                    initialUrl={demoPrefill}
                  />
                </div>
              )}
              {modes.includes("browser") && (
                <div
                  className={`stage-pane stage-browser${snapshot.browser ? " has-browser" : ""}${snapshot.site ? " has-site" : ""}`}
                  hidden={stage !== "browser"}
                >
                  {browserAvailable ? (
                    <SharedBrowser
                      roomId={room.id}
                      browser={snapshot.browser ?? null}
                      canHost={canHost}
                      onChanged={refreshRoom}
                      initialUrl={browserPrefill}
                    />
                  ) : (
                    <section className="browser-app-only">
                      <header>
                        <span>
                          <KIcon name="globe" size={17} />
                          {n.browserTitle}
                        </span>
                      </header>
                      <div className="player-state" role="note">
                        <KIcon name="monitor" size={38} />
                        <h2>{n.browserTitle}</h2>
                        <p>{n.browserHostAppOnly}</p>
                        <p>{n.browserHostPhoneNote}</p>
                      </div>
                    </section>
                  )}
                  {siteAvailable && (
                    <RoomWebsite
                      roomId={room.id}
                      site={snapshot.site ?? null}
                      canHost={canHost}
                      sharedBrowser={browserAvailable}
                      initialUrl={browserPrefill}
                      onOpenInBrowser={(url) => {
                        setBrowserPrefill(url);
                        setStageChoice("browser");
                      }}
                      onChanged={refreshRoom}
                    />
                  )}
                </div>
              )}
              {modes.includes("search") && (
                <div className="stage-pane" hidden={stage !== "search"}>
                  <RoomSearch
                    roomId={room.id}
                    queue={snapshot.queue}
                    active={stage === "search"}
                    onAdded={refreshRoom}
                  />
                </div>
              )}
              {(stage === "demo" || stage === "browser") && momentBar}
            </div>
          </MomentsProvider>
          <Tabs.Root
            className="room-side"
            value={active}
            onValueChange={(value) => setTab(value as typeof tab)}
          >
            {joined && (
              <Tabs.List
                className="room-tabs room-tabs-pc"
                aria-label={n.roomTabs}
              >
                <Tabs.Trigger value="chat">
                  <KIcon name="chat" size={16} filled={active === "chat"} />
                  {t.chat}
                </Tabs.Trigger>
                {/* The people button: who is here at a glance, as in the apps. */}
                <Tabs.Trigger
                  value="people"
                  className="room-people-pill"
                  title={n.membersOpen}
                >
                  <span className="room-people-faces" aria-hidden="true">
                    {members.slice(0, 3).map((member) => (
                      <UserAvatar
                        key={member.user_id}
                        userId={member.user_id}
                        name={nameOf(member.user_id)}
                        available={
                          !!profilesById.get(member.user_id)?.avatar_path
                        }
                        version={
                          profilesById.get(member.user_id)?.media_updated_at
                        }
                      />
                    ))}
                  </span>
                  {n.tabPeople}
                  <span className="room-tab-count">{members.length}</span>
                </Tabs.Trigger>
              </Tabs.List>
            )}
            {open && guest && (
              <p className="guest-note" role="note">
                <span>{t.guests.you}</span>
                <Link href="/signup" className="text-link">
                  {t.guests.signup}
                </Link>
              </p>
            )}
            {open && !guest && (
              <div className="room-voice-strip">
                <VoiceLounge roomId={room.id} profiles={profiles} compact />
              </div>
            )}
            {/* Panels stay mounted so switching tabs never loses a chat
              draft; inactive panels are only hidden. */}
            <Tabs.Content
              value="chat"
              forceMount
              hidden={active !== "chat"}
              className="room-panel-chat shared-chat room-chat-panel"
            >
              {!joined ? (
                <div className="room-join">
                  <MessageCircle size={28} strokeWidth={1.4} />
                  <p>{n.joinHint}</p>
                  {userId ? (
                    <form action={join}>
                      <input type="hidden" name="room" value={room.id} />
                      <button
                        className="button button-primary"
                        disabled={pending}
                      >
                        {n.join}
                      </button>
                      <ActionStatus result={joinResult} />
                    </form>
                  ) : (
                    <Link
                      className="button button-primary"
                      href={`/login?next=/room/${room.id}`}
                    >
                      {n.login}
                    </Link>
                  )}
                  {!userId && guestEntry && <GuestEntry room={room.id} />}
                </div>
              ) : (
                <>
                  {hideBots && (
                    <p className="chat-bots-hidden" role="status">
                      <KIcon name="robot" size={14} />
                      {n.membersBotsHidden}
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => changeHideBots(false)}
                      >
                        {n.membersShowBots}
                      </button>
                    </p>
                  )}
                  <ol
                    className="chat-messages"
                    ref={chat}
                    onScroll={(event) => {
                      following.current = nearBottom(event.currentTarget);
                    }}
                    aria-label={t.chat}
                    aria-live="polite"
                  >
                    {shownMessages.map((message, index) => {
                      const previous = shownMessages[index - 1];
                      // Consecutive messages from one person within 5 minutes
                      // read as one block: name and avatar only on the first.
                      const continued =
                        !message.reply_to &&
                        previous?.sender_id === message.sender_id &&
                        Date.parse(message.created_at) -
                          Date.parse(previous.created_at) <
                          300000;
                      const role = members.find(
                        (m) => m.user_id === message.sender_id,
                      )?.role;
                      const quoted = message.reply_to
                        ? messagesById.get(message.reply_to)
                        : undefined;
                      return (
                        <li
                          key={message.id}
                          className={[
                            "chat-message",
                            message.sender_id === userId && "message-own",
                            continued && "message-continued",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          style={
                            {
                              "--author": authorColor(message.sender_id),
                            } as CSSProperties
                          }
                        >
                          {avatarOf(message.sender_id)}
                          <div className="message-content">
                            <div className="message-meta">
                              <strong>
                                <EmojiText text={nameOf(message.sender_id)} />
                              </strong>
                              {isBot(message.sender_id) && (
                                <span
                                  className="message-role role-bot"
                                  title={n.botMark}
                                >
                                  <Emoji char="🤖" label="" /> {n.botMark}
                                </span>
                              )}
                              {profilesById.get(message.sender_id)
                                ?.is_guest && (
                                <span className="message-role role-guest">
                                  {t.guests.badge}
                                </span>
                              )}
                              {(role === "owner" || role === "moderator") && (
                                <span className={`message-role role-${role}`}>
                                  {n[role]}
                                </span>
                              )}
                              <time dateTime={message.created_at}>
                                {new Date(
                                  message.created_at,
                                ).toLocaleTimeString(locale, {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                  timeZone: "UTC",
                                })}{" "}
                                UTC
                              </time>
                            </div>
                            {message.reply_to && (
                              <p
                                className="message-quote"
                                style={
                                  quoted
                                    ? ({
                                        "--author": authorColor(
                                          quoted.sender_id,
                                        ),
                                      } as CSSProperties)
                                    : undefined
                                }
                              >
                                <KIcon name="reply" size={12} />
                                {quoted ? (
                                  <>
                                    <strong>{nameOf(quoted.sender_id)}</strong>
                                    <span>{shortText(quoted)}</span>
                                  </>
                                ) : (
                                  <span>{n.chatReplyGone}</span>
                                )}
                              </p>
                            )}
                            {blocked.has(message.sender_id) ? (
                              <BlockedMessage>
                                <p className="message-bubble">
                                  {message.kind === "text"
                                    ? message.body
                                    : shortText(message)}
                                </p>
                              </BlockedMessage>
                            ) : message.kind === "sticker" &&
                              isStickerId(message.sticker_id) ? (
                              <ChatSticker
                                id={message.sticker_id}
                                label={n[`sticker${message.sticker_id}`]}
                              />
                            ) : message.kind === "image" ? (
                              <ChatImage id={message.id} />
                            ) : (
                              <p className="message-bubble">
                                <SpoilerText
                                  text={message.body}
                                  label={n.spoilerShow}
                                />
                              </p>
                            )}
                            <div
                              className="message-actions"
                              role="group"
                              aria-label={n.chatActions}
                            >
                              {canReply && (
                                <button
                                  type="button"
                                  className="text-link"
                                  aria-label={n.chatReply}
                                  title={n.chatReply}
                                  onClick={() => setReplyTo(message.id)}
                                >
                                  <KIcon name="reply" size={13} />
                                </button>
                              )}
                              {message.kind === "text" && (
                                <button
                                  type="button"
                                  className="text-link"
                                  aria-label={
                                    copied === message.id
                                      ? n.chatCopied
                                      : n.chatCopy
                                  }
                                  title={
                                    copied === message.id
                                      ? n.chatCopied
                                      : n.chatCopy
                                  }
                                  onClick={() => {
                                    void navigator.clipboard
                                      ?.writeText(message.body)
                                      .then(() => {
                                        setCopied(message.id);
                                        window.setTimeout(
                                          () => setCopied(""),
                                          1500,
                                        );
                                      })
                                      .catch(() => {});
                                  }}
                                >
                                  <KIcon
                                    name={
                                      copied === message.id ? "check" : "copy"
                                    }
                                    size={13}
                                  />
                                </button>
                              )}
                              {canReport &&
                                message.sender_id !== userId &&
                                !isBot(message.sender_id) && (
                                  <ReportButton
                                    type="message"
                                    target={message.id}
                                    name={`${nameOf(message.sender_id)}: ${shortText(message)}`}
                                    blockUser={
                                      guest ? undefined : message.sender_id
                                    }
                                    onDone={refreshRoom}
                                  />
                                )}
                              {(message.sender_id === userId || canHost) && (
                                <DeleteMessage id={message.id} />
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                    {!shownMessages.length && (
                      <li className="chat-empty">
                        <MessageCircle size={32} strokeWidth={1.3} />
                        <strong>{n.emptyChat}</strong>
                        <p>{n.chatWelcome}</p>
                      </li>
                    )}
                  </ol>
                  {room.closed_at ? (
                    <p className="room-closed-note">{n.closed}</p>
                  ) : (
                    <ChatComposer
                      room={room.id}
                      demoEnabled={demoAvailable && !snapshot.demo}
                      onDemo={() => {
                        setStageChoice("demo");
                        refreshRoom();
                      }}
                      mediaEnabled={!!snapshot.mediaEnabled}
                      guest={guest}
                      onSent={() => setRefresh((value) => value + 1)}
                      reply={
                        replying
                          ? {
                              id: replying.id,
                              name: nameOf(replying.sender_id),
                              preview: shortText(replying),
                            }
                          : null
                      }
                      onCancelReply={() => setReplyTo(null)}
                    />
                  )}
                </>
              )}
            </Tabs.Content>
            {joined && (
              <Tabs.Content
                value="people"
                forceMount
                hidden={active !== "people"}
                className="room-panel-people shared-members"
              >
                <h2 className="room-panel-title">
                  {n.members} · {members.length}
                </h2>
                <label className="members-hide-bots">
                  <KIcon name="robot" size={18} />
                  <span>
                    {n.membersHideBots}
                    <small>{n.chatHideBotsHint}</small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={hideBots}
                    onChange={(event) => changeHideBots(event.target.checked)}
                  />
                </label>
                <ul className="member-list">
                  {members.map((member) => (
                    <li className="member-row" key={member.user_id}>
                      <span className="member-identity">
                        <UserAvatar
                          className="member-avatar"
                          userId={member.user_id}
                          name={nameOf(member.user_id)}
                          available={
                            !!profilesById.get(member.user_id)?.avatar_path
                          }
                          version={
                            profilesById.get(member.user_id)?.media_updated_at
                          }
                        />
                        <span className="member-details">
                          <strong>
                            {nameOf(member.user_id)}
                            {member.user_id === userId && (
                              <small className="member-you">
                                {" "}
                                · {n.membersYou}
                              </small>
                            )}
                          </strong>
                          <small className={`member-role role-${member.role}`}>
                            {isBot(member.user_id) ? (
                              <>
                                <Emoji char="🤖" label="" /> {n.botMark}
                              </>
                            ) : profilesById.get(member.user_id)?.is_guest ? (
                              t.guests.badge
                            ) : (
                              n[member.role]
                            )}
                          </small>
                        </span>
                      </span>
                      <div className="member-actions">
                        {mine?.role === "owner" &&
                          member.role !== "owner" &&
                          !profilesById.get(member.user_id)?.is_guest && (
                            <RoomAction
                              room={room.id}
                              user={member.user_id}
                              operation={
                                member.role === "moderator"
                                  ? "demote"
                                  : "promote"
                              }
                            >
                              {member.role === "moderator"
                                ? n.demote
                                : n.promote}
                            </RoomAction>
                          )}
                        {(mine?.role === "owner" ||
                          (mine?.role === "moderator" &&
                            member.role === "member")) &&
                          member.user_id !== userId &&
                          member.role !== "owner" && (
                            <RoomAction
                              room={room.id}
                              user={member.user_id}
                              operation="kick"
                            >
                              {n.kick}
                            </RoomAction>
                          )}
                        {canReport &&
                          member.user_id !== userId &&
                          !isBot(member.user_id) && (
                            <ReportButton
                              type="user"
                              target={member.user_id}
                              name={nameOf(member.user_id)}
                              blockUser={guest ? undefined : member.user_id}
                              onDone={refreshRoom}
                            />
                          )}
                      </div>
                    </li>
                  ))}
                </ul>
                {canHost && open && room.guests_allowed !== undefined && (
                  <GuestsSetting
                    roomId={room.id}
                    open={admitsGuests(room)}
                    onChanged={refreshRoom}
                  />
                )}
                {mine?.role === "owner" && !room.closed_at && (
                  <InvitePanel room={room.id} invites={snapshot.invites} />
                )}
                {userId && (
                  <div className="room-leave">
                    <RoomAction
                      room={room.id}
                      user={userId}
                      operation={mine?.role === "owner" ? "close" : "leave"}
                    >
                      {mine?.role === "owner" ? n.closeRoom : n.leave}
                    </RoomAction>
                  </div>
                )}
              </Tabs.Content>
            )}
          </Tabs.Root>
        </RoomLayout>
      </div>
    </RoomFullscreen>
  );
}
export function JoinInvitation({
  configured,
  signedIn,
  guests = false,
}: {
  /** People without an account may enter here (migration 3900). */
  guests?: boolean;
  configured: boolean;
  signedIn: boolean;
}) {
  const { t } = useWorkspace();
  const n = t.network;
  const [token, setToken] = useState("");
  const [result, submit, pending] = useActionState(redeemInvite, initialResult);
  useEffect(() => {
    let candidate = window.location.hash.slice(1);
    try {
      if (!candidate)
        candidate = sessionStorage.getItem("katsodi.pendingInvite") || "";
      if (inviteTokenSchema.safeParse(candidate).success)
        sessionStorage.setItem("katsodi.pendingInvite", candidate);
    } catch {
      /* The fragment still works with browser storage disabled. */
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Restore a tab-scoped invitation after hydration.
    setToken(inviteTokenSchema.safeParse(candidate).success ? candidate : "");
  }, []);
  return (
    <section className="invitation-page">
      <PageIntro
        eyebrow={t.design.invitationEyebrow}
        title={n.invitation}
        description={t.design.invitationHint}
        motif="people"
      />
      <div className="invitation-body">
        {!configured ? (
          <BackendNotice />
        ) : !token ? (
          <p>{n.inviteMissing}</p>
        ) : !signedIn ? (
          <div className="invitation-ways">
            <Link className="button button-primary" href="/login?next=/join">
              {n.login}
            </Link>
            {guests && (
              <>
                <span className="invitation-or">{t.guests.or}</span>
                <GuestEntry token={token} />
              </>
            )}
          </div>
        ) : (
          <form className="form-card" action={submit}>
            <input type="hidden" name="token" value={token} />
            <p>{n.inviteHint}</p>
            <button className="button button-primary" disabled={pending}>
              {pending ? n.pending : n.accept}
            </button>
            <ActionStatus result={result} />
          </form>
        )}
      </div>
    </section>
  );
}

/** Message text with ||spoilers|| hidden until clicked (bots hide plot answers this way). */
function SpoilerText({ text, label }: { text: string; label: string }) {
  const parts = text.split(/\|\|([\s\S]+?)\|\|/);
  return (
    <>
      {parts.map((part, index) =>
        index % 2 ? (
          <Spoiler key={index} text={part} label={label} />
        ) : (
          <EmojiText key={index} text={part} />
        ),
      )}
    </>
  );
}
function Spoiler({ text, label }: { text: string; label: string }) {
  const [shown, setShown] = useState(false);
  return shown ? (
    <span className="spoiler spoiler-shown">
      <EmojiText text={text} />
    </span>
  ) : (
    <button
      type="button"
      className="spoiler"
      onClick={() => setShown(true)}
      aria-label={label}
      title={label}
    >
      {label}
    </button>
  );
}
