"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Bell, X } from "lucide-react";
import { initialResult } from "@/lib/server/contracts";
import { answerInvitation, markNoticesRead } from "@/lib/server/event-actions";
import { noticesSchema, noticeText, type Notice } from "@/lib/notices";
import { refreshPush } from "@/lib/platform/push";
import { ActionStatus } from "./action-status";
import { EventTime } from "./event-time";
import { PageIntro, StatePanel } from "./page-design";
import { useWorkspace } from "./workspace-provider";

/** How often an open page asks; invitations last three minutes. */
const POLL_MS = 45_000;
/** Older ones wait in the list instead of popping up. */
const POPUP_MS = 5 * 60_000;

/**
 * The bell in the header: how many are new, and a small card for one that
 * has just come. Hidden for guests and before migration 4000.
 */
export function NoticeBell() {
  const { t, locale } = useWorkspace();
  const n = t.notices;
  const pathname = usePathname();
  const [unread, setUnread] = useState<number | null>(null);
  const [popup, setPopup] = useState<Notice | null>(null);
  const shown = useRef(new Set<string>());
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/account/notices");
      const parsed = noticesSchema.safeParse(await response.json());
      if (!parsed.success) return setUnread(null);
      setUnread(parsed.data.unread);
      const fresh = parsed.data.items.find(
        (item) =>
          !item.read &&
          !shown.current.has(item.id + item.created_at) &&
          Date.now() - Date.parse(item.created_at) < POPUP_MS,
      );
      if (!fresh) return;
      shown.current.add(fresh.id + fresh.created_at);
      setPopup(fresh);
    } catch {
      /* Offline: the last known state stays. */
    }
  }, []);
  const known = unread !== null;
  useEffect(() => {
    if (known) void refreshPush(locale);
  }, [known, locale]);
  useEffect(() => {
    const ask = () => {
      if (document.visibilityState === "visible") void load();
    };
    ask();
    const timer = setInterval(ask, POLL_MS);
    document.addEventListener("visibilitychange", ask);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [load, pathname]);
  if (unread === null) return null;
  const words = popup && noticeText(popup, locale);
  return (
    <>
      <Link
        href="/notifications"
        className="notice-bell"
        aria-label={
          unread ? n.unread.replace("{count}", String(unread)) : n.title
        }
      >
        <Bell size={19} aria-hidden="true" />
        {unread > 0 && <b aria-hidden="true">{unread > 9 ? "9+" : unread}</b>}
      </Link>
      {popup && words && pathname !== "/notifications" && (
        <aside className="notice-popup" role="status">
          <div>
            <strong>{words.title}</strong>
            <p>{words.body}</p>
            <Link href={words.url} onClick={() => setPopup(null)}>
              {n.open}
            </Link>
          </div>
          <button
            type="button"
            aria-label={n.close}
            onClick={() => setPopup(null)}
          >
            <X size={17} />
          </button>
        </aside>
      )}
    </>
  );
}

function InvitationAnswer({ invite }: { invite: string }) {
  const { t } = useWorkspace();
  const [result, submit, pending] = useActionState(
    answerInvitation,
    initialResult,
  );
  if (result.status === "success") return null;
  return (
    <form action={submit} className="event-actions">
      <input type="hidden" name="invite" value={invite} />
      <button
        className="button button-primary"
        name="accept"
        value="true"
        disabled={pending}
      >
        {t.notices.accept}
      </button>
      <button
        className="button button-secondary"
        name="accept"
        value="false"
        disabled={pending}
      >
        {t.notices.decline}
      </button>
      <ActionStatus result={result} />
    </form>
  );
}

/** The list; opening it marks everything read. */
export function NoticesPage({
  items,
  signedIn,
}: {
  items: Notice[] | undefined;
  signedIn: boolean;
}) {
  const { t, locale } = useWorkspace();
  const n = t.notices;
  useEffect(() => {
    if (items?.some((item) => !item.read)) void markNoticesRead();
  }, [items]);
  return (
    <>
      <PageIntro
        eyebrow={t.design.personalEyebrow}
        title={n.title}
        description={n.intro}
      >
        <Link href="/settings#notifications" className="button button-secondary">
          <Bell size={17} aria-hidden="true" /> {n.push}
        </Link>
      </PageIntro>
      {!signedIn ? (
        <StatePanel title={n.login}>
          <Link
            href="/login?next=/notifications"
            className="button button-primary"
          >
            {t.network.login}
          </Link>
        </StatePanel>
      ) : !items ? (
        <StatePanel title={t.events.unavailable} />
      ) : !items.length ? (
        <StatePanel title={n.empty} />
      ) : (
        <ul className="notice-list">
          {items.map((item) => {
            const words = noticeText(item, locale);
            return (
              <li key={item.id} data-unread={!item.read}>
                <div>
                  <strong>{words.title}</strong>
                  <EventTime at={item.created_at} relative />
                </div>
                <p>{words.body}</p>
                {item.kind === "room_invite" && item.data.invite_id ? (
                  <InvitationAnswer invite={item.data.invite_id} />
                ) : (
                  <Link href={words.url} className="text-link">
                    {n.open}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
