import { z } from "zod";
import { CONTACT_LIMITS, normalizeEmail, normalizePhone } from "./contacts";
import { isRealDate } from "./dates";
import { LINK_LIMIT, tidyLink } from "./link";
import { PERSON_LIMITS } from "./people";
import { ALIGNMENTS, MAX_FONT_SIZE, MAX_LINES, MIN_FONT_SIZE, SHEET_FONTS } from "./rich-text";

const levelSchema = z.enum(["low", "medium", "high", "critical"]);
const statusSchema = z.enum(["todo", "in_progress", "done"]);
const repeatSchema = z.enum(["daily", "weekly", "monthly"]).nullable();
const dueDateSchema = z.string().refine(isRealDate, "must be a real date, YYYY-MM-DD").nullable();
const ownersSchema = z.array(z.string().trim().min(1).max(40)).max(5);
const titleSchema = z.string().trim().min(1, "title is required").max(200);
const descriptionSchema = z.string().max(2000);
const engagementToneSchema = z.enum(["normal", "flag", "travel", "social"]);
// A little over what the editor lets someone type, because its lines are joined with spaces.
const timeSchema = z.string().trim().max(100).nullable();
const subjectSchema = z.string().trim().min(1, "subject is required").max(550);
const venueSchema = z.string().trim().max(250);

const personSchema = z.object({
  name: z.string().trim().min(1, "a person needs a name").max(PERSON_LIMITS.name),
  role: z.string().trim().max(PERSON_LIMITS.role).optional(),
  phone: z.string().trim().max(PERSON_LIMITS.phone).optional(),
  email: z.string().trim().max(PERSON_LIMITS.email).optional(),
});
const linkSchema = z
  .string()
  .trim()
  .max(LINK_LIMIT)
  .refine((value) => tidyLink(value) !== null, "must be a web link such as https://meet.google.com/abc")
  .transform((value) => tidyLink(value) ?? "");
const contactsSchema = z.array(personSchema).max(20);
const attendeesSchema = z.array(personSchema).max(100);

const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/, "must be a colour such as #1c4587");
const richTextSchema = z
  .array(
    z.object({
      align: z.enum(ALIGNMENTS).optional(),
      runs: z
        .array(
          z.object({
            text: z.string().min(1).max(1000),
            color: colorSchema.optional(),
            highlight: colorSchema.optional(),
            bold: z.boolean().optional(),
            italic: z.boolean().optional(),
            underline: z.boolean().optional(),
            font: z.enum(SHEET_FONTS).optional(),
            size: z.number().min(MIN_FONT_SIZE).max(MAX_FONT_SIZE).multipleOf(0.5).optional(),
          })
        )
        .max(500),
    })
  )
  .min(1)
  .max(MAX_LINES);
const formatSchema = z
  .object({ time: richTextSchema.nullable(), subject: richTextSchema.nullable(), venue: richTextSchema.nullable() })
  .partial();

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
  endDate: dueDateSchema.optional(),
  time: timeSchema.optional(),
  subject: subjectSchema,
  venue: venueSchema.optional(),
  tone: engagementToneSchema.optional(),
  footer: z.boolean().optional(),
});

export const patchEngagementSchema = z
  .object({
    date: dueDateSchema,
    endDate: dueDateSchema,
    time: timeSchema,
    subject: subjectSchema,
    venue: venueSchema,
    tone: engagementToneSchema,
    footer: z.boolean(),
    contacts: contactsSchema,
    attendees: attendeesSchema,
    link: linkSchema,
    doneAt: z.iso.datetime().nullable(),
    cancelledAt: z.iso.datetime().nullable(),
    format: formatSchema,
    deletedAt: z.null(),
  })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, { message: "no valid fields to update" });

const sheetKeySchema = z.string().regex(/^(title|heading:[0-2]|unscheduled|day:\d{4}-\d{2}-\d{2}(\.\.\d{4}-\d{2}-\d{2})?)$/);
/** A date, or "first..last" for a stretch of days. */
const dayKeySchema = z.string().refine((key) => {
  const [first, last, ...rest] = key.split("..");
  return rest.length === 0 && isRealDate(first) && (last === undefined || (isRealDate(last) && last > first));
}, "must be a date, or two joined by ..");

export const sheetChangeSchema = z.object({
  entries: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        patch: z
          .object({
            date: dueDateSchema,
            endDate: dueDateSchema,
            time: timeSchema,
            subject: subjectSchema,
            venue: venueSchema,
            tone: engagementToneSchema,
            footer: z.boolean(),
            contacts: contactsSchema,
            attendees: attendeesSchema,
            link: linkSchema,
            doneAt: z.iso.datetime().nullable(),
            cancelledAt: z.iso.datetime().nullable(),
            format: formatSchema,
            deletedAt: z.iso.datetime().nullable(),
          })
          .partial(),
      })
    )
    .max(500),
  sheet: z
    .object({
      cells: z.record(sheetKeySchema, richTextSchema.nullable()),
      fills: z.record(dayKeySchema, colorSchema.nullable()),
    })
    .partial()
    .optional(),
});

/** Text to read for meetings, calls and travel: typed, pasted or heard in a recording. */
export const captureSchema = z.object({
  text: z.string().trim().min(1, "there is nothing to read").max(60_000, "that is over 60,000 characters"),
});

const contactFields = {
  name: z.string().trim().min(1, "a contact needs a name").max(CONTACT_LIMITS.name),
  role: z.string().trim().max(CONTACT_LIMITS.role),
  phones: z
    .array(z.string().trim().max(40).refine((value) => normalizePhone(value) !== null, "must be a phone number such as +91 98765 43210"))
    .max(CONTACT_LIMITS.phones)
    .transform((list) => [...new Set(list.map((value) => normalizePhone(value)!))]),
  emails: z
    .array(z.string().trim().max(120).refine((value) => normalizeEmail(value) !== null, "must be an email address"))
    .max(CONTACT_LIMITS.emails)
    .transform((list) => [...new Set(list.map((value) => normalizeEmail(value)!))]),
};

/** Someone added to the contact book by hand. */
export const createContactSchema = z.object({
  name: contactFields.name,
  role: contactFields.role.optional(),
  phones: contactFields.phones.optional(),
  emails: contactFields.emails.optional(),
});

export const patchContactSchema = z
  .object({ ...contactFields, deletedAt: z.iso.datetime().nullable() })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, { message: "no valid fields to update" });

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

export const pushUnsubscribeSchema = z.object({ endpoint: z.string().url() });

/** Formats a ZodError into a single readable message for an API response. */
export function formatZodError(error: z.ZodError): string {
  return error.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message)).join("; ");
}
