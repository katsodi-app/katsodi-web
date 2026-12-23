import "server-only";
import { currentAccount } from "@/lib/supabase/server";
import {
  adminReportsSchema,
  adminSuspensionsSchema,
  moderationLogSchema,
  ownReportsSchema,
  suspensionSchema,
  type ModerationState,
  type OwnReport,
  type Suspension,
} from "@/lib/reports";
import { CHAT_IMAGE_BUCKET, MAX_IMAGE_OUTPUT } from "@/lib/chat-media";
import { prepareChatImage } from "./chat-images";

type Client = NonNullable<Awaited<ReturnType<typeof currentAccount>>["client"]>;

/** The administrator's queue; undefined before migration 3800. */
export async function moderationState(
  client: Client,
): Promise<ModerationState | undefined> {
  const [reports, suspensions, log] = await Promise.all([
    client.rpc("admin_reports"),
    client.rpc("admin_suspensions"),
    client.rpc("admin_moderation_log"),
  ]);
  const a = adminReportsSchema.safeParse(reports.data),
    b = adminSuspensionsSchema.safeParse(suspensions.data),
    c = moderationLogSchema.safeParse(log.data);
  return a.success && b.success && c.success
    ? { reports: a.data, suspensions: b.data, log: c.data }
    : undefined;
}

/** Why the caller's account cannot act now, or null. */
export async function mySuspension(client: Client): Promise<Suspension | null> {
  const result = await client.rpc("my_suspension");
  const parsed = suspensionSchema.safeParse(result.data ?? null);
  return !result.error && parsed.success ? parsed.data : null;
}

/** The caller's own reports; undefined signed out or before the migration. */
export async function myReports(): Promise<OwnReport[] | undefined> {
  const { client, user } = await currentAccount();
  if (!client || !user) return undefined;
  const result = await client.rpc("my_reports");
  const parsed = ownReportsSchema.safeParse(result.data);
  return !result.error && parsed.success ? parsed.data : undefined;
}

/** The picture of an open report: the database and storage admit only the administrator. */
export async function reportedImage(
  reportId: string,
): Promise<Uint8Array | null> {
  const { client, user } = await currentAccount();
  if (!client || !user) return null;
  const path = await client.rpc("admin_report_image", { p_report: reportId });
  if (path.error || typeof path.data !== "string") return null;
  const file = await client.storage.from(CHAT_IMAGE_BUCKET).download(path.data);
  if (file.error || !file.data || file.data.size > MAX_IMAGE_OUTPUT)
    return null;
  const image = await prepareChatImage(
    new Uint8Array(await file.data.arrayBuffer()),
  );
  return new Uint8Array(image.data);
}
