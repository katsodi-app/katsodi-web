"use client";
import Link from "next/link";
import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { CalendarPlus, Link2, Music2, Users, Video } from "lucide-react";
import { fandoms } from "@/lib/fandoms";
import { canOpenRoom, type RoomEvent } from "@/lib/events";
import { initialResult, type ActionResult } from "@/lib/server/contracts";
import {
  calloffEvent,
  createEvent,
  editEvent,
  enterEvent,
  openEvent,
  setAttendance,
} from "@/lib/server/event-actions";
import { ActionStatus } from "./action-status";
import { EventTime, useNow } from "./event-time";
import { FandomPicker } from "./fandom-picker";
import { PageIntro, StatePanel } from "./page-design";
import { useWorkspace } from "./workspace-provider";

type Action = (prev: ActionResult, form: FormData) => Promise<ActionResult>;

/** One button that does one thing with the event. */
function EventButton({
  action,
  event,
  values = {},
  kind = "secondary",
  confirm,
  children,
}: {
  action: Action;
  event: string;
  values?: Record<string, string>;
  kind?: "primary" | "secondary";
  confirm?: string;
  children: ReactNode;
}) {
  const [result, submit, pending] = useActionState(action, initialResult);
  return (
    <form
      action={submit}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      <input type="hidden" name="event" value={event} />
      {Object.entries(values).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <button className={`button button-${kind}`} disabled={pending}>
        {children}
      </button>
      {result.status === "error" && <ActionStatus result={result} />}
    </form>
  );
}

/** What everyone sees about an event: when, what, who calls, how many come. */
function EventFacts({ event }: { event: RoomEvent }) {
  const { t } = useWorkspace();
  const e = t.events;
  const Icon = event.format === "music" ? Music2 : Video;
  const fandom = fandoms.find((item) => item.id === event.fandom_id)?.name;
  return (
    <>
      <p className="event-when">
        <EventTime at={event.starts_at} />
        <EventTime at={event.starts_at} relative />
      </p>
      <p className="event-facts">
        <span>
          <Icon size={15} aria-hidden="true" />
          {event.format === "music" ? e.music : e.video}
        </span>
        {fandom && <span>{fandom}</span>}
        <span>
          {event.mine ? e.youHost : e.host.replace("{name}", event.host_name)}
        </span>
        <span>
          <Users size={15} aria-hidden="true" />
          {e.count.replace("{count}", String(event.count))}
        </span>
        {event.visibility === "link" && (
          <span>
            <Link2 size={15} aria-hidden="true" />
            {e.byLink}
          </span>
        )}
        {event.room_open && <b>{e.roomOpen}</b>}
      </p>
    </>
  );
}

function Attendance({ event }: { event: RoomEvent }) {
  const { t } = useWorkspace();
  if (event.mine) return null;
  return (
    <EventButton
      action={setAttendance}
      event={event.id}
      values={{ going: String(!event.going) }}
      kind={event.going ? "secondary" : "primary"}
    >
      {event.going ? t.events.notGoing : t.events.going}
    </EventButton>
  );
}

function EventList({
  events,
  signedIn,
}: {
  events: RoomEvent[];
  signedIn: boolean;
}) {
  return (
    <ul className="event-list">
      {events.map((event) => (
        <li key={event.id}>
          <h3>
            <Link href={`/events/${event.id}`}>{event.title}</Link>
          </h3>
          <EventFacts event={event} />
          {signedIn && <Attendance event={event} />}
        </li>
      ))}
    </ul>
  );
}

export function EventsPage({
  events,
  signedIn,
}: {
  /** Undefined before migration 4000. */
  events: RoomEvent[] | undefined;
  signedIn: boolean;
}) {
  const { t } = useWorkspace();
  const e = t.events;
  const mine = events?.filter((event) => event.mine || event.going) ?? [];
  const others = events?.filter((event) => !event.mine && !event.going) ?? [];
  return (
    <>
      <PageIntro eyebrow={e.eyebrow} title={e.title} description={e.intro}>
        {events && (
          <Link
            href={signedIn ? "/events/new" : "/login?next=/events"}
            className="button button-primary"
          >
            <CalendarPlus size={18} aria-hidden="true" />
            {signedIn ? e.plan : e.login}
          </Link>
        )}
      </PageIntro>
      {!events ? (
        <StatePanel title={e.unavailable} />
      ) : !events.length ? (
        <StatePanel title={e.empty} description={e.emptyHint} />
      ) : (
        <>
          {mine.length > 0 && (
            <section className="event-section">
              <h2>{e.mine}</h2>
              <EventList events={mine} signedIn={signedIn} />
            </section>
          )}
          {others.length > 0 && (
            <section className="event-section">
              <h2>{e.others}</h2>
              <EventList events={others} signedIn={signedIn} />
            </section>
          )}
        </>
      )}
    </>
  );
}

/** "2026-12-24T20:00" in this device's time zone, for the time field. */
function localInput(time: number): string {
  const date = new Date(time);
  return new Date(time - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

/** Planning a new evening, or changing one's words and time. */
export function EventForm({ event }: { event?: RoomEvent }) {
  const { t } = useWorkspace();
  const e = t.events;
  const now = useNow();
  const [result, submit, pending] = useActionState(
    event ? editEvent : createEvent,
    initialResult,
  );
  const [fandom, setFandom] = useState("");
  // Sent by hand: a form's own action would clear the fields on an error.
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const when = new Date(String(form.get("when")));
    if (Number.isNaN(when.getTime())) return;
    form.delete("when");
    form.set("starts_at", when.toISOString());
    form.set("fandom_id", fandom);
    startTransition(() => submit(form));
  };
  // The time field starts from this device's clock, known only here.
  if (now === null) return null;
  return (
    <form className="form-card" onSubmit={send}>
      {event && <input type="hidden" name="event" value={event.id} />}
      <label>
        {e.name}
        <input
          name="title"
          required
          minLength={3}
          maxLength={80}
          defaultValue={event?.title}
        />
      </label>
      <label>
        {e.when}
        <input
          name="when"
          type="datetime-local"
          required
          min={event ? undefined : localInput(now)}
          max={localInput(now + 90 * 24 * 60 * 60_000)}
          defaultValue={event && localInput(Date.parse(event.starts_at))}
        />
        <small>{e.whenHint}</small>
      </label>
      <label>
        {e.description} ({t.optional})
        <textarea
          name="description"
          maxLength={500}
          defaultValue={event?.description}
        />
      </label>
      {!event && (
        <>
          <label>
            {e.format}
            <select name="format" defaultValue="video">
              <option value="video">{e.video}</option>
              <option value="music">{e.music}</option>
            </select>
          </label>
          <label>
            {e.visibility}
            <select name="visibility" defaultValue="public">
              <option value="public">{e.public}</option>
              <option value="link">{e.link}</option>
            </select>
          </label>
          <FandomPicker value={fandom} onChange={setFandom} />
          <label>
            {e.source} ({t.optional})
            <input
              name="url"
              type="url"
              maxLength={2048}
              placeholder="https://…"
            />
          </label>
        </>
      )}
      <button className="button button-primary" disabled={pending}>
        {pending ? t.network.pending : event ? e.save : e.create}
      </button>
      <ActionStatus result={result} />
    </form>
  );
}

export function NewEventPage({
  available,
  signedIn,
}: {
  available: boolean;
  signedIn: boolean;
}) {
  const { t } = useWorkspace();
  const e = t.events;
  return (
    <>
      <PageIntro eyebrow={e.eyebrow} title={e.plan} description={e.intro} />
      {!available ? (
        <StatePanel title={e.unavailable} />
      ) : !signedIn ? (
        <StatePanel title={e.login}>
          <Link
            href="/login?next=/events/new"
            className="button button-primary"
          >
            {t.network.login}
          </Link>
        </StatePanel>
      ) : (
        <div className="event-form">
          <EventForm />
        </div>
      )}
    </>
  );
}

export function EventPage({
  event,
  signedIn,
}: {
  event: RoomEvent | null;
  signedIn: boolean;
}) {
  const { t } = useWorkspace();
  const e = t.events;
  const now = useNow();
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!event || event.cancelled)
    return (
      <StatePanel
        title={event ? e.cancelled : e.missing}
        description={event ? event.title : e.missingHint}
      >
        <Link href="/events" className="button button-primary">
          {e.all}
        </Link>
      </StatePanel>
    );
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/events/${event.id}`,
      );
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const openable = now !== null && canOpenRoom(event.starts_at, now);
  const over = now !== null && !openable && Date.parse(event.starts_at) < now;
  return (
    <>
      <PageIntro
        eyebrow={e.eyebrow}
        title={event.title}
        description={event.description}
      />
      <section className="event-card">
        <EventFacts event={event} />
        {event.url && (
          <p className="event-source">
            <a href={event.url} target="_blank" rel="noreferrer noopener">
              {event.url}
            </a>
          </p>
        )}
        <div className="event-actions">
          {event.room_open ? (
            signedIn ? (
              <EventButton action={enterEvent} event={event.id} kind="primary">
                {e.enter}
              </EventButton>
            ) : (
              event.public_room && (
                <Link
                  href={`/room/${event.public_room}`}
                  className="button button-primary"
                >
                  {e.enter}
                </Link>
              )
            )
          ) : (
            event.mine &&
            openable && (
              <EventButton action={openEvent} event={event.id} kind="primary">
                {e.open}
              </EventButton>
            )
          )}
          {signedIn ? (
            !over && <Attendance event={event} />
          ) : (
            <Link
              href={`/login?next=/events/${event.id}`}
              className="button button-secondary"
            >
              {t.network.login}
            </Link>
          )}
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void copy()}
          >
            <Link2 size={17} aria-hidden="true" />
            {copied ? e.copied : e.copy}
          </button>
          {event.mine && !event.opened && !over && (
            <button
              type="button"
              className="button button-secondary"
              aria-expanded={editing}
              onClick={() => setEditing(!editing)}
            >
              {e.edit}
            </button>
          )}
          {event.mine && !over && (
            <EventButton
              action={calloffEvent}
              event={event.id}
              confirm={e.cancelConfirm}
            >
              {e.cancel}
            </EventButton>
          )}
        </div>
        {!event.room_open && now !== null && (
          <p className="form-hint">
            {over || (event.opened && !event.mine)
              ? e.late
              : event.mine
                ? e.openHint
                : e.waiting}
          </p>
        )}
      </section>
      {editing && event.mine && !event.opened && (
        <div className="event-form">
          <EventForm key={event.starts_at + event.title} event={event} />
        </div>
      )}
    </>
  );
}
