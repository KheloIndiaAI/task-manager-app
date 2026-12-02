import { Redis } from "@upstash/redis";
import type { Note, Task } from "./types";

// Each task/note is its own Redis key, with a Set index per collection for
// listing. This is what makes writes atomic at the item level: creating,
// updating or deleting one task never reads or rewrites any other task's
// data, so concurrent requests touching *different* items can never clobber
// each other (the failure mode the old whole-array model had). Two requests
// racing to update the exact same item can still last-write-wins — that's
// the ordinary, accepted behavior of a REST API with no optimistic
// concurrency control (ETags/version checks), not the systemic risk before.
const TASKS_INDEX = "taskmanager:tasks:index";
const NOTES_INDEX = "taskmanager:notes:index";
const taskKey = (id: string) => `taskmanager:task:${id}`;
const noteKey = (id: string) => `taskmanager:note:${id}`;

// Supports both a standalone Upstash account (UPSTASH_REDIS_REST_*) and
// Vercel's "Upstash for Redis" marketplace integration, which injects the
// same REST API under KV_REST_API_* names instead.
const redisUrl = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const hasRedis = Boolean(redisUrl && redisToken);

const redis = hasRedis ? new Redis({ url: redisUrl!, token: redisToken! }) : null;

// Fallback store so the app runs locally with zero setup. Data is lost on
// server restart. Set up Redis (see README) for persistence and before
// deploying to Vercel.
type MemStore = { tasks: Map<string, Task>; notes: Map<string, Note> };
const globalForMem = globalThis as unknown as { __taskManagerMemStore?: MemStore };
const mem: MemStore = globalForMem.__taskManagerMemStore ?? { tasks: new Map(), notes: new Map() };
globalForMem.__taskManagerMemStore = mem;

if (!hasRedis) {
  console.warn(
    "[storage] UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN not set — using an in-memory store. " +
      "Data will be lost on restart and is NOT shared across serverless instances. See README for setup."
  );
}

function newId(): string {
  return crypto.randomUUID();
}

// ---- Tasks ----

export async function listTasks(): Promise<Task[]> {
  if (!redis) return Array.from(mem.tasks.values());
  const ids = await redis.smembers(TASKS_INDEX);
  if (ids.length === 0) return [];
  const items = await redis.mget<(Task | null)[]>(...ids.map(taskKey));
  return items.filter((t): t is Task => t !== null);
}

export async function getTask(id: string): Promise<Task | undefined> {
  if (!redis) return mem.tasks.get(id);
  const task = await redis.get<Task>(taskKey(id));
  return task ?? undefined;
}

export async function createTask(
  input: Omit<Task, "id" | "createdAt" | "updatedAt">
): Promise<Task> {
  const [task] = await createTasks([input]);
  return task;
}

/** Creates several tasks in one pipelined round trip instead of one per task. */
export async function createTasks(
  inputs: Omit<Task, "id" | "createdAt" | "updatedAt">[]
): Promise<Task[]> {
  if (inputs.length === 0) return [];
  const now = new Date().toISOString();
  const newTasks: Task[] = inputs.map((input) => ({
    ...input,
    id: newId(),
    createdAt: now,
    updatedAt: now,
  }));

  if (!redis) {
    for (const task of newTasks) mem.tasks.set(task.id, task);
    return newTasks;
  }

  const pipeline = redis.pipeline();
  for (const task of newTasks) {
    pipeline.set(taskKey(task.id), task);
    pipeline.sadd(TASKS_INDEX, task.id);
  }
  await pipeline.exec();
  return newTasks;
}

export async function updateTask(
  id: string,
  patch: Partial<Omit<Task, "id" | "createdAt">>
): Promise<Task | null> {
  if (!redis) {
    const existing = mem.tasks.get(id);
    if (!existing) return null;
    const updated: Task = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    mem.tasks.set(id, updated);
    return updated;
  }
  const existing = await redis.get<Task>(taskKey(id));
  if (!existing) return null;
  const updated: Task = { ...existing, ...patch, updatedAt: new Date().toISOString() };
  await redis.set(taskKey(id), updated);
  return updated;
}

export async function deleteTask(id: string): Promise<boolean> {
  if (!redis) return mem.tasks.delete(id);
  const existing = await redis.get(taskKey(id));
  if (!existing) return false;
  await redis.pipeline().del(taskKey(id)).srem(TASKS_INDEX, id).exec();
  return true;
}

// ---- Notes ----

export async function listNotes(): Promise<Note[]> {
  let notes: Note[];
  if (!redis) {
    notes = Array.from(mem.notes.values());
  } else {
    const ids = await redis.smembers(NOTES_INDEX);
    if (ids.length === 0) return [];
    const items = await redis.mget<(Note | null)[]>(...ids.map(noteKey));
    notes = items.filter((n): n is Note => n !== null);
  }
  return notes.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createNote(
  input: Omit<Note, "id" | "createdAt"> & { id?: string }
): Promise<Note> {
  const note: Note = { ...input, id: input.id ?? newId(), createdAt: new Date().toISOString() };
  if (!redis) {
    mem.notes.set(note.id, note);
    return note;
  }
  await redis.pipeline().set(noteKey(note.id), note).sadd(NOTES_INDEX, note.id).exec();
  return note;
}

export async function deleteNote(id: string): Promise<boolean> {
  if (!redis) return mem.notes.delete(id);
  const existing = await redis.get(noteKey(id));
  if (!existing) return false;
  await redis.pipeline().del(noteKey(id)).srem(NOTES_INDEX, id).exec();
  return true;
}
