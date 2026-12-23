"use client";
import { useSyncExternalStore } from "react";
import { relativeTime } from "@/lib/events";
import { useWorkspace } from "./workspace-provider";

const TICK_MS = 30_000;
const subscribe = (listener: () => void) => {
  const timer = setInterval(listener, TICK_MS);
  return () => clearInterval(timer);
};
/** The time now, in steps of 30 seconds; null while the server renders. */
export function useNow(): number | null {
  return useSyncExternalStore<number | null>(
    subscribe,
    () => Math.floor(Date.now() / TICK_MS) * TICK_MS,
    () => null,
  );
}

/**
 * A moment in the reader's own time zone, which only the browser knows:
 * empty until it runs there.
 */
export function EventTime({
  at,
  relative = false,
}: {
  at: string;
  relative?: boolean;
}) {
  const { locale } = useWorkspace();
  const now = useNow();
  return (
    <time dateTime={at} className="event-time">
      {now === null
        ? " "
        : relative
          ? relativeTime(at, now, locale)
          : new Intl.DateTimeFormat(locale, {
              weekday: "short",
              day: "numeric",
              month: "long",
              hour: "2-digit",
              minute: "2-digit",
            }).format(new Date(at))}
    </time>
  );
}
