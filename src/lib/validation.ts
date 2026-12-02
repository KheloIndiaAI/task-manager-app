import { z } from "zod";

const levelSchema = z.enum(["low", "medium", "high", "critical"]);
const statusSchema = z.enum(["todo", "in_progress", "done"]);
const dueDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD")
  .nullable();

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, "title is required").max(200),
  description: z.string().max(2000).optional(),
  dueDate: dueDateSchema.optional(),
  priority: levelSchema.optional(),
  urgency: levelSchema.optional(),
});

export const patchTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().max(2000),
    status: statusSchema,
    priority: levelSchema,
    urgency: levelSchema,
    dueDate: dueDateSchema,
  })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, { message: "no valid fields to update" });

export const createNoteSchema = z.object({
  transcript: z.string().trim().min(1, "transcript is required").max(20000),
  source: z.enum(["live", "upload", "typed"]).optional(),
  audioUrl: z.string().url().nullable().optional(),
});

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: z.string().url(),
});

/** Formats a ZodError into a single readable message for an API response. */
export function formatZodError(error: z.ZodError): string {
  return error.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message)).join("; ");
}
