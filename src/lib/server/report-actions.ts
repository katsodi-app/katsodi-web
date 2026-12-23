"use server";
import { revalidatePath } from "next/cache";
import { currentAccount, currentActor } from "@/lib/supabase/server";
import {
  REPORT_NOTE_MAX,
  reportReasons,
  reportTargets,
  suspensionDays,
  type ReportReason,
  type ReportTarget,
} from "@/lib/reports";
import { uuid, type ActionResult } from "./contracts";

async function call(
  name: string,
  args: Record<string, unknown>,
): Promise<ActionResult> {
  // Guests report too (migration 3900); decisions need the administrator.
  const { client, user } = await (name === "report_content"
    ? currentActor()
    : currentAccount());
  if (!client) return { status: "error", code: "unconfigured" };
  if (!user) return { status: "error", code: "auth" };
  try {
    const { error } = await client.rpc(name, args);
    if (!error) return { status: "success", code: "saved" };
    return {
      status: "error",
      code:
        error.code === "PGRST202"
          ? "mediaUnavailable"
          : error.message.includes("slow_down")
            ? "rateLimit"
            : error.message.includes("account_suspended")
              ? "suspended"
              : error.message.includes("request_unavailable")
                ? "requestUnavailable"
                : error.message.includes("invalid_request")
                  ? "invalid"
                  : "failed",
    };
  } catch {
    return { status: "error", code: "failed" };
  }
}

/** Reports a message, a person or a room to the administrator. */
export async function reportContent(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const type = form.get("type"),
    target = uuid.safeParse(form.get("target")),
    reason = form.get("reason"),
    note = String(form.get("note") ?? "").trim();
  if (
    !target.success ||
    !reportTargets.includes(type as ReportTarget) ||
    !reportReasons.includes(reason as ReportReason) ||
    note.length > REPORT_NOTE_MAX
  )
    return { status: "error", code: "invalid" };
  return call("report_content", {
    p_type: type,
    p_target: target.data,
    p_reason: reason,
    p_note: note || null,
  });
}

/**
 * The administrator's decision: "remove" (delete the message, close the
 * room) and/or "days" of suspension (0: for good); neither dismisses it.
 */
export async function decideReport(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const report = uuid.safeParse(form.get("report")),
    days = String(form.get("days") ?? ""),
    reason = String(form.get("reason") ?? "").trim();
  if (
    !report.success ||
    (days !== "" && !suspensionDays.some((d) => String(d) === days)) ||
    reason.length > 300
  )
    return { status: "error", code: "invalid" };
  const result = await call("decide_report", {
    p_report: report.data,
    p_remove: form.get("remove") === "1",
    p_suspend_days: days === "" ? null : Number(days),
    p_reason: reason || null,
  });
  revalidatePath("/admin");
  return result;
}

export async function liftSuspension(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const user = uuid.safeParse(form.get("user"));
  if (!user.success) return { status: "error", code: "invalid" };
  const result = await call("lift_suspension", { p_user: user.data });
  revalidatePath("/admin");
  return result;
}
