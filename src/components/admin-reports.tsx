"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Ban, Check, Trash2, Undo2 } from "lucide-react";
import { decideReport, liftSuspension } from "@/lib/server/report-actions";
import { initialResult } from "@/lib/server/contracts";
import {
  suspensionDays,
  type AdminReport,
  type ModerationState,
} from "@/lib/reports";
import { ActionStatus } from "./action-status";
import { useWorkspace } from "./workspace-provider";

function Decision({ report }: { report: AdminReport }) {
  const { t } = useWorkspace();
  const s = t.safety;
  const [result, submit, pending] = useActionState(decideReport, initialResult);
  const [days, setDays] = useState("");
  const [remove, setRemove] = useState(false);
  const acts = remove || days !== "";
  return (
    <form action={submit} className="report-decide">
      <input type="hidden" name="report" value={report.id} />
      {report.target_type !== "user" && (
        <label>
          <input
            type="checkbox"
            name="remove"
            value="1"
            checked={remove}
            onChange={(event) => setRemove(event.target.checked)}
          />
          {report.target_type === "message" ? s.deleteMessage : s.closeRoom}
        </label>
      )}
      {report.target_user && (
        <label>
          {s.suspend}
          <select
            name="days"
            value={days}
            onChange={(event) => setDays(event.target.value)}
          >
            <option value="">{s.suspendNo}</option>
            {suspensionDays.map((value) => (
              <option key={value} value={value}>
                {value === 0
                  ? s.forever
                  : s.suspendDays.replace("{days}", String(value))}
              </option>
            ))}
          </select>
        </label>
      )}
      <input
        name="reason"
        maxLength={300}
        aria-label={s.decisionReason}
        placeholder={s.decisionReason}
      />
      <button
        className={`button button-small ${acts ? "button-primary" : "button-secondary"}`}
        disabled={pending}
      >
        {acts ? <Check size={15} /> : <Undo2 size={15} />}
        {acts ? s.apply : s.dismiss}
      </button>
      <ActionStatus
        result={result.status === "error" ? result : initialResult}
      />
    </form>
  );
}

function Lift({ user }: { user: string }) {
  const { t } = useWorkspace();
  const [result, submit, pending] = useActionState(
    liftSuspension,
    initialResult,
  );
  return (
    <form action={submit}>
      <input type="hidden" name="user" value={user} />
      <button
        className="button button-secondary button-small"
        disabled={pending}
      >
        {t.safety.lift}
      </button>
      <ActionStatus
        result={result.status === "error" ? result : initialResult}
      />
    </form>
  );
}

/** The administrator's reports, suspended accounts and the action log. */
export function AdminReports({ state }: { state: ModerationState }) {
  const { t, locale } = useWorkspace();
  const s = t.safety;
  const [all, setAll] = useState(false);
  const open = state.reports.filter((r) => r.status === "open");
  const shown = all ? state.reports : open;
  const when = (value: string) =>
    new Date(value).toLocaleString(locale, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  return (
    <>
      <div className="admin-filter" role="group" aria-label={s.reports}>
        <button type="button" aria-pressed={!all} onClick={() => setAll(false)}>
          {t.admin.pending} ({open.length})
        </button>
        <button type="button" aria-pressed={all} onClick={() => setAll(true)}>
          {t.admin.all} ({state.reports.length})
        </button>
      </div>
      {shown.length ? (
        <ul className="report-list">
          {shown.map((report) => (
            <li key={report.id}>
              <header>
                <strong>{s[`about_${report.target_type}`]}</strong>
                <span className="admin-badge">
                  {s[`reason_${report.reason}`]}
                </span>
                {report.status !== "open" && (
                  <span className="admin-badge">
                    {s[`status_${report.status}`]}
                  </span>
                )}
                {report.same > 1 && (
                  <span className="admin-badge">
                    {s.same.replace("{count}", String(report.same))}
                  </span>
                )}
                <time dateTime={report.created_at}>
                  {when(report.created_at)}
                </time>
              </header>
              <p>
                {report.target_username ? (
                  <Link
                    href={`/profile/${report.target_username}`}
                    className="text-link"
                  >
                    {report.target_name} @{report.target_username}
                  </Link>
                ) : (
                  s.accountGone
                )}
                {report.suspended && (
                  <span className="report-suspended">
                    <Ban size={13} /> {s.suspended}
                  </span>
                )}
                {report.content.room && <> · {report.content.room}</>}
              </p>
              {(report.content.text ||
                report.content.bio ||
                report.content.description) && (
                <blockquote>
                  {report.has_image
                    ? s.picture
                    : report.content.text ||
                      report.content.bio ||
                      report.content.description}
                </blockquote>
              )}
              {report.content.url && (
                <p className="report-url">{report.content.url}</p>
              )}
              {report.has_image && report.status === "open" && (
                <details>
                  <summary>{s.showPicture}</summary>
                  {/* eslint-disable-next-line @next/next/no-img-element -- Private bytes behind the administrator's own route. */}
                  <img
                    src={`/api/admin/reports/${report.id}/image`}
                    alt={s.picture}
                    loading="lazy"
                  />
                </details>
              )}
              <p className="form-hint">
                {s.from}{" "}
                {report.reporter_username
                  ? `@${report.reporter_username}`
                  : s.accountGone}
                {report.note && <>: «{report.note}»</>}
              </p>
              {report.status === "open" && <Decision report={report} />}
            </li>
          ))}
        </ul>
      ) : (
        <p>{s.none}</p>
      )}
      {state.suspensions.length > 0 && (
        <section>
          <h3>{s.suspendedAccounts}</h3>
          <ul className="report-list">
            {state.suspensions.map((item) => (
              <li key={item.user_id}>
                <header>
                  <strong>
                    {item.display_name} @{item.username}
                  </strong>
                  <span>
                    {item.until
                      ? s.until.replace("{date}", when(item.until))
                      : s.forever}
                  </span>
                </header>
                {item.reason && <p>{item.reason}</p>}
                <Lift user={item.user_id} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {state.log.length > 0 && (
        <details className="report-log">
          <summary>
            <Trash2 size={14} aria-hidden="true" /> {s.log}
          </summary>
          <ul>
            {state.log.map((item) => (
              <li key={item.id}>
                <time dateTime={item.created_at}>{when(item.created_at)}</time>{" "}
                {s[`log_${item.action}`]}{" "}
                {item.target_name && <strong>{item.target_name}</strong>}
                {item.detail && <> · {item.detail}</>}
                {item.actor && <small> @{item.actor}</small>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
