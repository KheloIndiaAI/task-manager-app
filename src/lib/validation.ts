import { z } from "zod";
import { isRealDate } from "./dates";

const levelSchema = z.enum(["low", "medium", "high", "critical"]);
const statusSchema = z.enum(["todo", "in_progress", "done"]);
const repeatSchema = z.enum(["daily", "weekly", "monthly"]).nullable();
const dueDateSchema = z.string().refine(isRealDate, "must be a real date, YYYY-MM-DD").nullable();
const ownersSchema = z.array(z.string().trim().min(1).max(40)).max(5);
const titleSchema = z.string().trim().min(1, "title is required").max(200);
const descriptionSchema = z.string().max(2000);
const engagementToneSchema = z.enum(["normal", "flag", "travel", "social"]);
const timeSchema = z.string().trim().max(60).nullable();
const subjectSchema = z.string().trim().min(1, "subject is required").max(200);
const venueSchema = z.string().trim().max(200);

export const createTaskSchema = z.object({
  title: titleSchema,
  description: descriptionSchema.optional(),
  dueDate: dueDateSchema.optional(),
  priority: levelSchema.optional(),
  statedUrgency: levelSchema.optional(),
  owners: ownersSchema.optional(),
  repeat: repeatSchema.optional(),
});

export const patchTaskSchema = z
  .object({
    title: titleSchema,
    description: descriptionSchema,
    status: statusSchema,
    priority: levelSchema,
    urgencyOverride: levelSchema.nullable(),
    dueDate: dueDateSchema,
    owners: ownersSchema,
    repeat: repeatSchema,
    deletedAt: z.null(),
  })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, { message: "no valid fields to update" });

export const createEngagementSchema = z.object({
  date: dueDateSchema.optional(),
  time: timeSchema.optional(),
  subject: subjectSchema,
  venue: venueSchema.optional(),
  tone: engagementToneSchema.optional(),
});

export const patchEngagementSchema = z
  .object({
    date: dueDateSchema,
    time: timeSchema,
    subject: subjectSchema,
    venue: venueSchema,
    tone: engagementToneSchema,
    deletedAt: z.null(),
  })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, { message: "no valid fields to update" });

export const createNoteSchema = z.object({
  transcript: z.string().trim().min(1, "the note is empty").max(60_000, "the note is over 60,000 characters"),
  source: z.enum(["live", "upload", "typed"]).default("typed"),
  findTasks: z.boolean().default(true),
});

export const reviewNoteSchema = z.object({
  accepted: z
    .array(
      z.object({
        id: z.string(),
        title: titleSchema,
        dueDate: dueDateSchema,
        priority: levelSchema,
        urgency: levelSchema,
        owners: ownersSchema,
      })
    )
    .max(100),
});

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

export const pushUnsubscribeSchema = z.object({ endpoint: z.string().url() });

/** Formats a ZodError into a single readable message for an API response. */
export function formatZodError(error: z.ZodError): string {
  return error.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message)).join("; ");
}
