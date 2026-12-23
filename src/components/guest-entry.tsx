"use client";
import Link from "next/link";
import { useActionState, useEffect } from "react";
import { DoorOpen } from "lucide-react";
import { enterAsGuest, setRoomGuests } from "@/lib/server/guest-actions";
import { initialResult } from "@/lib/server/contracts";
import { ActionStatus } from "./action-status";
import { useWorkspace } from "./workspace-provider";

/** A nickname instead of an account: enters the invitation's or public room. */
export function GuestEntry({ token, room }: { token?: string; room?: string }) {
  const { t } = useWorkspace();
  const g = t.guests;
  const n = t.network;
  const [result, submit, pending] = useActionState(enterAsGuest, initialResult);
  return (
    <form className="guest-entry" action={submit}>
      <strong>{g.title}</strong>
      <p>{g.hint}</p>
      {token && <input type="hidden" name="token" value={token} />}
      {room && <input type="hidden" name="room" value={room} />}
      <label>
        {g.name}
        <input
          name="name"
          required
          minLength={2}
          maxLength={24}
          autoComplete="nickname"
          placeholder={g.namePlaceholder}
        />
      </label>
      <label className="auth-consent">
        <input type="checkbox" name="terms" value="accepted" required />
        <span>
          {n.termsAgree.split(/({terms}|{privacy})/).map((part) =>
            part === "{terms}" ? (
              <Link key={part} href="/terms" target="_blank">
                {n.termsLink}
              </Link>
            ) : part === "{privacy}" ? (
              <Link key={part} href="/privacy" target="_blank">
                {n.privacyLink}
              </Link>
            ) : (
              part
            ),
          )}
        </span>
      </label>
      <button className="button button-primary" disabled={pending}>
        {pending ? n.pending : g.enter}
      </button>
      <ActionStatus result={result} />
    </form>
  );
}

/** Hosts: whether people without an account may enter by the link. */
export function GuestsSetting({
  roomId,
  open,
  onChanged,
}: {
  roomId: string;
  open: boolean;
  onChanged: () => void;
}) {
  const { t } = useWorkspace();
  const [result, submit, pending] = useActionState(
    setRoomGuests,
    initialResult,
  );
  useEffect(() => {
    if (result.status === "success") onChanged();
  }, [result, onChanged]);
  return (
    <form action={submit}>
      <input type="hidden" name="room" value={roomId} />
      <input type="hidden" name="open" value={String(!open)} />
      <label className="members-queue-setting">
        <DoorOpen size={18} aria-hidden="true" />
        <span>
          <strong>{t.guests.setting}</strong>
          <small>{t.guests.settingHint}</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={open}
          disabled={pending}
          onChange={(event) => event.currentTarget.form?.requestSubmit()}
        />
        {result.status === "error" && <ActionStatus result={result} />}
      </label>
    </form>
  );
}
