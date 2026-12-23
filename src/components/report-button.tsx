"use client";
import { useActionState, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Flag, X } from "lucide-react";
import { reportContent } from "@/lib/server/report-actions";
import { changeFriendship } from "@/lib/server/friend-actions";
import { initialResult, type ActionResult } from "@/lib/server/contracts";
import {
  REPORT_NOTE_MAX,
  reportReasons,
  type ReportTarget,
} from "@/lib/reports";
import { ActionStatus } from "./action-status";
import { ModalSurface } from "./modal-surface";
import { useWorkspace } from "./workspace-provider";

/** "Report" with its dialog: a reason, a note and, for a person, a block. */
export function ReportButton({
  type,
  target,
  name,
  blockUser,
  onDone,
  className = "text-link",
  children,
}: {
  type: ReportTarget;
  target: string;
  /** Who or what it is about, as shown in the dialog. */
  name: string;
  /** Offers to block this person at the same time. */
  blockUser?: string;
  onDone?: () => void;
  className?: string;
  children?: ReactNode;
}) {
  const { t } = useWorkspace();
  const s = t.safety;
  const [open, setOpen] = useState(false);
  const id = useId();
  const [result, submit, pending] = useActionState(
    async (prev: ActionResult, form: FormData): Promise<ActionResult> => {
      const sent = await reportContent(prev, form);
      if (sent.status === "success" && form.get("block") === "1" && blockUser) {
        const block = new FormData();
        block.set("user", blockUser);
        block.set("operation", "block");
        // The report is in either way; blocking can be repeated in Friends.
        await changeFriendship(initialResult, block).catch(() => {});
      }
      if (sent.status === "success") onDone?.();
      return sent;
    },
    initialResult,
  );
  const label = s[`report_${type}`];
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={children ? undefined : label}
        title={label}
        onClick={() => setOpen(true)}
      >
        {children ?? <Flag size={13} aria-hidden="true" />}
      </button>
      {open &&
        // Out of the message row: its small-button styles are not for a dialog.
        createPortal(
          <ModalSurface
            label={label}
            className="report-dialog"
            onClose={() => setOpen(false)}
          >
            <header>
              <h2>{label}</h2>
              <button
                type="button"
                className="report-close"
                aria-label={s.close}
                onClick={() => setOpen(false)}
              >
                <X size={18} />
              </button>
            </header>
            {result.status === "success" ? (
              <div className="report-sent" role="status">
                <p>{s.sent}</p>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => setOpen(false)}
                >
                  {s.close}
                </button>
              </div>
            ) : (
              <form action={submit}>
                <p className="report-about">{name}</p>
                <input type="hidden" name="type" value={type} />
                <input type="hidden" name="target" value={target} />
                <fieldset>
                  <legend>{s.reason}</legend>
                  {reportReasons.map((reason) => (
                    <label key={reason}>
                      <input
                        type="radio"
                        name="reason"
                        value={reason}
                        required
                      />
                      {s[`reason_${reason}`]}
                    </label>
                  ))}
                </fieldset>
                <label htmlFor={`${id}-note`}>{s.note}</label>
                <textarea
                  id={`${id}-note`}
                  name="note"
                  rows={3}
                  maxLength={REPORT_NOTE_MAX}
                />
                {blockUser && (
                  <label className="report-block">
                    <input type="checkbox" name="block" value="1" />
                    <span>
                      {s.block}
                      <small>{s.blockHint}</small>
                    </span>
                  </label>
                )}
                <p className="form-hint">{s.privacy}</p>
                <ActionStatus result={result} />
                <button className="button button-primary" disabled={pending}>
                  {pending ? t.network.pending : s.send}
                </button>
              </form>
            )}
          </ModalSurface>,
          document.body,
        )}
    </>
  );
}
