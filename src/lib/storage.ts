import { Redis } from "@upstash/redis";
import { fromPerson, mergeContacts, type Contact, type ContactInput } from "./contacts";
import { todayISO } from "./dates";
import { mergeEngagement, mergeSheet, withoutDuplicates } from "./engagement-logic";
import { snapshotOf } from "./history";
import { peopleCount } from "./people";
import { missingStandingMeetings } from "./standing-meetings";
import { blankTask } from "./task-logic";
import type {
  Engagement,
  NewEngagement,
  NewTask,
  PushSubscriptionRecord,
  SheetChange,
  SheetFormat,
  SheetPatch,
  SheetSnapshot,
  Task,
  Urgency,
} from "./types";

// Only the live site may use the live keys. Local runs and Vercel previews get their own,
// because they are often configured with the same Redis database.
function namespace(): string {
  if (process.env.DATA_NAMESPACE) return process.env.DATA_NAMESPACE;
  return process.env.VERCEL_ENV === "production"
    ? "taskmanager"
    : `taskmanager-${process.env.VERCEL_ENV || "development"}`;
}

const NS = namespace();
const indexKey = (kind: Kind) => `${NS}:${kind === "push" || kind === "history" ? kind : `${kind}s`}:index`;
const itemKey = (kind: Kind, id: string) => `${NS}:${kind}:${id}`;

// Supports both a standalone Upstash account and Vercel's marketplace integration (KV_* names).
const redisUrl = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const redis = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

type Kind = "task" | "push" | "engagement" | "sheet" | "history" | "contact";
type Records = {
  task: Task;
  push: PushSubscriptionRecord;
  engagement: Engagement;
  sheet: SheetFormat & { id: string };
  history: SheetSnapshot;
  contact: Contact;
};
type MemStore = { [K in Kind]: Map<string, Records[K]> };

const globalForMem = globalThis as unknown as { __taskManagerStore?: MemStore };
const mem: MemStore = (globalForMem.__taskManagerStore ??= {
  task: new Map(),
  push: new Map(),
  engagement: new Map(),
  sheet: new Map(),
  history: new Map(),
  contact: new Map(),
});

// A store made by an earlier version of this code, while the dev server kept running, lacks newer kinds.
mem.contact ??= new Map();

if (!redis) {
  console.warn("[storage] No Redis configured: using memory only, so data is lost on restart. See README.");
}

// Each record is its own key plus a set index, so writes to different items never overwrite each other.
async function readAll<K extends Kind>(kind: K): Promise<Records[K][]> {
  if (!redis) return Array.from(mem[kind].values()) as Records[K][];
  const ids = await redis.smembers(indexKey(kind));
  if (ids.length === 0) return [];
  const items = await redis.mget<(Records[K] | null)[]>(...ids.map((id) => itemKey(kind, id)));
  return items.filter((item) => item !== null) as Records[K][];
}

async function readOne<K extends Kind>(kind: K, id: string): Promise<Records[K] | null> {
  if (!redis) return (mem[kind].get(id) as Records[K] | undefined) ?? null;
  return redis.get<Records[K]>(itemKey(kind, id));
}

async function writeMany<K extends Kind>(kind: K, records: Records[K][]): Promise<void> {
  if (records.length === 0) return;
  if (!redis) {
    const store = mem[kind] as Map<string, Records[K]>;
    for (const record of records) store.set(record.id, record);
    return;
  }
  const pipeline = redis.pipeline();
  for (const record of records) {
    pipeline.set(itemKey(kind, record.id), record);
    pipeline.sadd(indexKey(kind), record.id);
  }
  await pipeline.exec();
}

async function remove(kind: Kind, id: string): Promise<boolean> {
  if (!redis) return mem[kind].delete(id);
  const [deleted] = await redis.pipeline().del(itemKey(kind, id)).srem(indexKey(kind), id).exec<[number, number]>();
  return deleted > 0;
}

// Records saved by earlier versions lack newer fields, and stored one `urgency` value.
function upgradeTask(raw: Task & { urgency?: Urgency }): Task {
  const { urgency, ...rest } = raw;
  return {
    ...blankTask(raw.title),
    ...rest,
    statedUrgency: raw.statedUrgency ?? (raw.noteId && urgency ? urgency : "low"),
    completedAt: raw.completedAt ?? (raw.status === "done" ? raw.updatedAt : null),
  };
}

function upgradeEngagement(raw: Engagement): Engagement {
  return {
    ...raw,
    endDate: raw.endDate ?? null,
    tone: raw.tone ?? "normal",
    venue: raw.venue ?? "",
    footer: raw.footer ?? false,
    contacts: raw.contacts ?? [],
    attendees: raw.attendees ?? [],
    link: raw.link ?? "",
    doneAt: raw.doneAt ?? null,
    cancelledAt: raw.cancelledAt ?? null,
    deletedAt: raw.deletedAt ?? null,
  };
}

// ---- Tasks ----

/** Includes recently deleted tasks; callers that only want live ones use listTasks. */
export async function listAllTasks(): Promise<Task[]> {
  return (await readAll("task")).map(upgradeTask);
}

export async function listTasks(): Promise<Task[]> {
  return (await listAllTasks()).filter((task) => !task.deletedAt);
}

export async function getTask(id: string): Promise<Task | null> {
  const task = await readOne("task", id);
  return task ? upgradeTask(task) : null;
}

export async function createTasks(inputs: NewTask[]): Promise<Task[]> {
  const now = new Date().toISOString();
  const tasks = inputs.map((input) => ({ ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now }));
  await writeMany("task", tasks);
  return tasks;
}

export async function updateTask(id: string, patch: Partial<NewTask>): Promise<Task | null> {
  const existing = await getTask(id);
  if (!existing) return null;
  const updated: Task = { ...existing, ...patch, updatedAt: new Date().toISOString() };
  await writeMany("task", [updated]);
  return updated;
}

export async function purgeTask(id: string): Promise<boolean> {
  return remove("task", id);
}

// ---- Engagements ----

/**
 * Includes recently deleted engagements; callers that only want live ones use listEngagements.
 * A meeting saved more than once (same days, time, subject and venue) is kept once: the others are
 * deleted, the way the Delete button does it, so they can't come back into view when one is edited.
 */
export async function listAllEngagements(): Promise<Engagement[]> {
  const saved = (await readAll("engagement")).map(upgradeEngagement);
  // Weekly meetings put themselves on the sheet.
  const weekly = missingStandingMeetings(new Set(saved.map((engagement) => engagement.id)));
  await writeMany("engagement", weekly);
  const all = [...saved, ...weekly];
  const live = all
    .filter((engagement) => !engagement.deletedAt)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  // The copy with people noted on it is the one to keep.
  const kept = new Set(withoutDuplicates([...live].sort((a, b) => peopleCount(b) - peopleCount(a))));
  const now = new Date().toISOString();
  const extra = live.filter((engagement) => !kept.has(engagement)).map((engagement) => ({ ...engagement, deletedAt: now, updatedAt: now }));
  if (extra.length === 0) return all;
  await writeMany("engagement", extra);
  const deleted = new Map(extra.map((engagement) => [engagement.id, engagement]));
  return all.map((engagement) => deleted.get(engagement.id) ?? engagement);
}

export async function listEngagements(): Promise<Engagement[]> {
  return (await listAllEngagements()).filter((engagement) => !engagement.deletedAt);
}

export async function getEngagement(id: string): Promise<Engagement | null> {
  const engagement = await readOne("engagement", id);
  return engagement ? upgradeEngagement(engagement) : null;
}

export async function createEngagements(inputs: NewEngagement[]): Promise<Engagement[]> {
  const now = Date.now();
  // A millisecond apart, so that entries added together keep the order they were written in.
  const engagements = inputs.map((input, index) => {
    const at = new Date(now + index).toISOString();
    return { ...input, id: crypto.randomUUID(), createdAt: at, updatedAt: at };
  });
  await writeMany("engagement", engagements);
  return engagements;
}

export async function updateEngagement(id: string, patch: Partial<NewEngagement>): Promise<Engagement | null> {
  const existing = await getEngagement(id);
  if (!existing) return null;
  const updated: Engagement = { ...mergeEngagement(existing, patch), updatedAt: new Date().toISOString() };
  await writeMany("engagement", [updated]);
  return updated;
}

export async function purgeEngagement(id: string): Promise<boolean> {
  return remove("engagement", id);
}

const SHEET_ID = "engagement";

export async function getSheetFormat(): Promise<SheetFormat> {
  const saved = await readOne("sheet", SHEET_ID);
  return { cells: saved?.cells ?? {}, fills: saved?.fills ?? {} };
}

async function updateSheetFormat(patch: SheetPatch): Promise<void> {
  await writeMany("sheet", [{ ...mergeSheet(await getSheetFormat(), patch), id: SHEET_ID }]);
}

/** Entries that no longer exist are skipped, so an edit made on another device can't block this one. */
export async function saveSheetChange(change: SheetChange): Promise<void> {
  await Promise.all([
    ...change.entries.map(({ id, patch }) => updateEngagement(id, patch)),
    change.sheet && updateSheetFormat(change.sheet),
  ]);
  await rememberPeopleOf(change.entries);
}

/** The people given a number, an email address or a designation on a meeting go into the contact book too. */
export async function rememberPeopleOf(entries: { id: string; patch: Partial<NewEngagement> }[]): Promise<void> {
  const people = entries.flatMap(({ id, patch }) =>
    [...(patch.contacts ?? []), ...(patch.attendees ?? [])]
      .filter((person) => person.phone || person.email || person.role)
      .map((person) => fromPerson(person, id))
  );
  if (people.length > 0) await saveContacts(people);
}

// ---- Contact book ----

const upgradeContact = (raw: Contact): Contact => ({
  ...raw,
  role: raw.role ?? "",
  phones: raw.phones ?? [],
  emails: raw.emails ?? [],
  engagementIds: raw.engagementIds ?? [],
  deletedAt: raw.deletedAt ?? null,
});

/** Includes deleted contacts; callers that only want live ones use listContacts. */
export async function listAllContacts(): Promise<Contact[]> {
  return (await readAll("contact")).map(upgradeContact);
}

export async function listContacts(): Promise<Contact[]> {
  return (await listAllContacts()).filter((contact) => !contact.deletedAt).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getContact(id: string): Promise<Contact | null> {
  const contact = await readOne("contact", id);
  return contact ? upgradeContact(contact) : null;
}

/** Adds people to the book, or adds to what it already has on them. Returns those added or changed. */
export async function saveContacts(inputs: ContactInput[]): Promise<Contact[]> {
  const changed = mergeContacts(await listAllContacts(), inputs);
  await writeMany("contact", changed);
  return changed;
}

export async function updateContact(id: string, patch: Partial<Omit<Contact, "id" | "createdAt" | "updatedAt">>): Promise<Contact | null> {
  const existing = await getContact(id);
  if (!existing) return null;
  const updated: Contact = { ...existing, ...patch, updatedAt: new Date().toISOString() };
  await writeMany("contact", [updated]);
  return updated;
}

// ---- Each day's sheet ----

/** Keeps the sheet as it stands as today's copy. Called after every change, so the last one of the day stays. */
export async function recordSheet(today: string = todayISO()): Promise<void> {
  const [engagements, format] = await Promise.all([listEngagements(), getSheetFormat()]);
  await writeMany("history", [{ ...snapshotOf(engagements, format, today), savedAt: new Date().toISOString() }]);
}

export async function listSnapshots(): Promise<SheetSnapshot[]> {
  return (await readAll("history")).map((snapshot) => ({ ...snapshot, entries: snapshot.entries.map(upgradeEngagement) }));
}

// ---- Push subscriptions ----

// Keyed by a hash of the endpoint, so re-subscribing the same browser updates its record.
async function hashEndpoint(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function listPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
  return readAll("push");
}

export async function savePushSubscription(input: {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}): Promise<PushSubscriptionRecord> {
  const record = { ...input, id: await hashEndpoint(input.endpoint), createdAt: new Date().toISOString() };
  await writeMany("push", [record]);
  return record;
}

export async function deletePushSubscriptionByEndpoint(endpoint: string): Promise<boolean> {
  return remove("push", await hashEndpoint(endpoint));
}

export async function deletePushSubscriptionById(id: string): Promise<boolean> {
  return remove("push", id);
}
