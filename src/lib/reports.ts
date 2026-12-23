import { z } from "zod";

/** Reports and moderation (migration 3800). */
export const reportReasons = [
  "spam",
  "abuse",
  "sexual",
  "violence",
  "child_safety",
  "illegal",
  "copyright",
  "impersonation",
  "other",
] as const;
export type ReportReason = (typeof reportReasons)[number];
export const reportTargets = ["message", "user", "room"] as const;
export type ReportTarget = (typeof reportTargets)[number];
export const REPORT_NOTE_MAX = 500;
/** What the administrator can choose; 0 is "for good". */
export const suspensionDays = [1, 7, 30, 0] as const;

export const ownReportsSchema = z.array(
  z.object({
    id: z.guid(),
    target_type: z.enum(reportTargets),
    name: z.string().nullable(),
    reason: z.enum(reportReasons),
    status: z.enum(["open", "actioned", "dismissed"]),
    created_at: z.string(),
  }),
);
export type OwnReport = z.infer<typeof ownReportsSchema>[number];

export const suspensionSchema = z
  .object({ until: z.string().nullable(), reason: z.string().nullable() })
  .nullable();
export type Suspension = NonNullable<z.infer<typeof suspensionSchema>>;

export const adminReportsSchema = z.array(
  z.object({
    id: z.guid(),
    target_type: z.enum(reportTargets),
    target_id: z.guid(),
    target_user: z.guid().nullable(),
    room_id: z.guid().nullable(),
    reason: z.enum(reportReasons),
    note: z.string().nullable(),
    content: z.object({
      text: z.string().optional(),
      kind: z.string().optional(),
      room: z.string().optional(),
      description: z.string().optional(),
      url: z.string().optional(),
      bio: z.string().optional(),
      username: z.string().optional(),
      display_name: z.string().optional(),
    }),
    has_image: z.boolean(),
    status: z.enum(["open", "actioned", "dismissed"]),
    created_at: z.string(),
    reporter_username: z.string().nullable(),
    target_username: z.string().nullable(),
    target_name: z.string().nullable(),
    suspended: z.boolean(),
    same: z.coerce.number(),
  }),
);
export type AdminReport = z.infer<typeof adminReportsSchema>[number];
export const adminSuspensionsSchema = z.array(
  z.object({
    user_id: z.guid(),
    username: z.string(),
    display_name: z.string(),
    until: z.string().nullable(),
    reason: z.string().nullable(),
  }),
);
export const moderationLogSchema = z.array(
  z.object({
    id: z.number(),
    action: z.enum([
      "dismiss",
      "delete_message",
      "close_room",
      "suspend",
      "unsuspend",
    ]),
    actor: z.string().nullable(),
    target_name: z.string().nullable(),
    detail: z.string().nullable(),
    created_at: z.string(),
  }),
);
export type ModerationState = {
  reports: AdminReport[];
  suspensions: z.infer<typeof adminSuspensionsSchema>;
  log: z.infer<typeof moderationLogSchema>;
};
